const {
  sequelize,
  Comercio,
  TipoProducto,
  TipoCaracteristica,
  Caracteristica,
  OpcionCaracteristica,
  ValorAtributo,
  Modelo,
  ModeloOpcion,
  Foto,
  Variante,
  HistorialPrecio,
} = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { armarCodigo, normalizarCodigo } = require('../utils/codigos');
const almacenamiento = require('./almacenamiento');
const { ofertaDe, precioVigente, esNuevo } = require('../utils/precios');
const { aplicarMovimiento } = require('./stock.service');

/**
 * Productos ("modelos") y sus variantes.
 *
 * Un MODELO es un diseño (ej. "Remera cuello V manga corta"), con número
 * correlativo propio del comercio, precio, características y fotos.
 * Cada VARIANTE es una combinación de los atributos del comercio (ej.
 * talle M + color negro) con su código (0147-MN) y su stock. Todo modelo
 * tiene al menos una variante.
 */

// --- Validaciones ---------------------------------------------------------------
function importe(valor, campo, { nulo = false } = {}) {
  if (nulo && (valor === null || valor === '' || valor === undefined)) return null;
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0 || n > 1e10) throw AppError.badRequest(`${campo} inválido`);
  return Math.round(n * 100) / 100;
}

function textoOpcional(valor, max) {
  if (valor === undefined) return undefined;
  if (valor === null) return null;
  const t = String(valor).trim();
  return t ? t.slice(0, max) : null;
}

const GENEROS = ['mujer', 'hombre', 'unisex'];
function validarGenero(valor) {
  if (!GENEROS.includes(valor)) throw AppError.badRequest('Elegí si es de mujer, de hombre o unisex');
  return valor;
}

/** Precio de oportunidad: vacío la quita; si no, tiene que ser menor que el precio. */
function validarOferta(valor, precio) {
  const oferta = importe(valor, 'Precio de oportunidad', { nulo: true });
  if (oferta !== null && oferta >= precio) throw AppError.badRequest('El precio de oportunidad tiene que ser menor que el precio de venta');
  return oferta;
}

function primeraMayuscula(t) {
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

// Opciones en minúscula dentro del nombre ("Remera cuello V"), salvo siglas.
function enMinuscula(t) {
  return t.length > 1 && t.charAt(1) === t.charAt(1).toLowerCase() ? t.charAt(0).toLowerCase() + t.slice(1) : t;
}

/** Carga lo necesario para validar y armar nombres/códigos de un comercio. */
async function contexto(comercioId, transaction) {
  // En secuencia (no Promise.all): dentro de una transacción hay una sola conexión.
  const comercio = await Comercio.findByPk(comercioId, { transaction });
  const valores = await ValorAtributo.findAll({ where: conComercio(comercioId), transaction });
  const opciones = await OpcionCaracteristica.findAll({ where: conComercio(comercioId), transaction });
  const caracteristicas = await Caracteristica.findAll({ where: conComercio(comercioId), transaction });
  return {
    comercio,
    valores: new Map(valores.map((v) => [v.id, v])),
    opciones: new Map(opciones.map((o) => [o.id, o])),
    caracteristicas: new Map(caracteristicas.map((c) => [c.id, c])),
  };
}

async function tipoDelComercio(comercioId, tipoId, transaction) {
  const tipo = await TipoProducto.findOne({
    where: conComercio(comercioId, { id: Number(tipoId) || 0 }),
    include: [{ model: TipoCaracteristica, as: 'caracteristicas' }],
    transaction,
  });
  if (!tipo) throw AppError.badRequest('Elegí un tipo de producto');
  return tipo;
}

/** Valida las opciones elegidas: del comercio, y una sola por característica de elección única. */
function validarOpciones(ctx, opcionIds) {
  const ids = [...new Set((Array.isArray(opcionIds) ? opcionIds : []).map(Number))];
  const porCaracteristica = new Map();
  for (const id of ids) {
    const op = ctx.opciones.get(id);
    if (!op) throw AppError.badRequest('Alguna característica elegida no existe');
    const lista = porCaracteristica.get(op.caracteristicaId) || [];
    lista.push(op);
    porCaracteristica.set(op.caracteristicaId, lista);
  }
  for (const [caracId, lista] of porCaracteristica) {
    const c = ctx.caracteristicas.get(caracId);
    if (!c.multiple && lista.length > 1) throw AppError.badRequest(`En "${c.nombre}" se elige una sola opción`);
  }
  return ids;
}

/** Nombre automático: tipo + opciones de las características marcadas "en nombre", en su orden. */
function armarNombre(ctx, tipo, opcionIds) {
  const partes = [tipo.nombre];
  const elegidas = opcionIds.map((id) => ctx.opciones.get(id));
  const tcs = [...tipo.caracteristicas].sort((a, b) => a.orden - b.orden);
  for (const tc of tcs) {
    if (!tc.enNombre) continue;
    const ops = elegidas.filter((o) => o.caracteristicaId === tc.caracteristicaId).sort((a, b) => a.orden - b.orden);
    for (const o of ops) partes.push(enMinuscula(o.nombre));
  }
  return primeraMayuscula(partes.join(' ')).slice(0, 160);
}

/** Valida una celda de la grilla (valor1Id, valor2Id) contra los atributos del comercio. */
function validarCelda(ctx, celda) {
  const res = {};
  for (const n of [1, 2]) {
    const usa = Boolean(ctx.comercio[`atributo${n}Nombre`]);
    const id = celda[`valor${n}Id`] ? Number(celda[`valor${n}Id`]) : null;
    if (!usa) {
      if (id) throw AppError.badRequest('Este comercio no usa ese atributo');
      res[`valor${n}Id`] = null;
      continue;
    }
    const valor = id ? ctx.valores.get(id) : null;
    if (!valor || valor.atributo !== n) {
      throw AppError.badRequest(`Elegí ${ctx.comercio[`atributo${n}Nombre`].toLowerCase()} para cada cantidad`);
    }
    res[`valor${n}Id`] = id;
  }
  return res;
}

function codigoVariante(ctx, numero, valor1Id, valor2Id) {
  const c1 = valor1Id ? ctx.valores.get(valor1Id).codigo : null;
  const c2 = valor2Id ? ctx.valores.get(valor2Id).codigo : null;
  const codigo = armarCodigo(numero, ctx.comercio.digitosModelo, c1, c2);
  return { codigo, codigoBusqueda: normalizarCodigo(codigo) };
}

/**
 * Suma cantidades a un modelo según una grilla [{ valor1Id, valor2Id, cantidad }]:
 * crea la variante si no existe y registra un movimiento ("carga" o "compra").
 * Devuelve [{ variante, cantidad }] de lo que se sumó.
 */
async function cargarGrilla(ctx, modelo, grilla, usuarioId, transaction, { nota = null, tipo = 'carga', compraId = null } = {}) {
  const cargado = [];
  const existentes = await Variante.findAll({ where: { modeloId: modelo.id }, transaction });
  const clave = (a, b) => `${a || 0}-${b || 0}`;
  const porClave = new Map(existentes.map((v) => [clave(v.valor1Id, v.valor2Id), v]));
  for (const celda of grilla) {
    const { valor1Id, valor2Id } = validarCelda(ctx, celda);
    const cantidad = Number(celda.cantidad || 0);
    if (!Number.isInteger(cantidad) || cantidad < 0 || cantidad > 100000) throw AppError.badRequest('Cantidad inválida');
    let variante = porClave.get(clave(valor1Id, valor2Id));
    if (!variante) {
      variante = await Variante.create(
        { comercioId: modelo.comercioId, modeloId: modelo.id, valor1Id, valor2Id, ...codigoVariante(ctx, modelo.numero, valor1Id, valor2Id) },
        { transaction }
      );
      porClave.set(clave(valor1Id, valor2Id), variante);
    } else if (!variante.activo) {
      await variante.update({ activo: true }, { transaction });
    }
    if (cantidad > 0) {
      await aplicarMovimiento({
        comercioId: modelo.comercioId,
        varianteId: variante.id,
        tipo,
        cantidad,
        usuarioId,
        nota,
        compraId,
        transaction,
      });
      cargado.push({ variante, cantidad });
    }
  }
  return cargado;
}

async function siguienteNumero(comercioId, transaction) {
  const comercio = await Comercio.findByPk(comercioId, { transaction, lock: transaction.LOCK.UPDATE });
  const numero = comercio.proximoNumeroModelo;
  await comercio.update({ proximoNumeroModelo: numero + 1 }, { transaction });
  return numero;
}

// --- Alta, edición, duplicado -----------------------------------------------------
async function crear(comercioId, usuarioId, datos, { puedeVerCostos = true } = {}) {
  return sequelize.transaction(async (transaction) => {
    const ctx = await contexto(comercioId, transaction);
    const tipo = await tipoDelComercio(comercioId, datos.tipoId, transaction);
    const opcionIds = validarOpciones(ctx, datos.opciones);
    const nombreManual = textoOpcional(datos.nombre, 160);
    let grilla = Array.isArray(datos.cantidades) ? datos.cantidades : [];
    const usaAtributos = Boolean(ctx.comercio.atributo1Nombre || ctx.comercio.atributo2Nombre);
    if (!usaAtributos) grilla = [{ cantidad: grilla[0] ? grilla[0].cantidad : 0 }];
    if (grilla.length === 0) throw AppError.badRequest('Cargá al menos una combinación con su cantidad');

    const numero = await siguienteNumero(comercioId, transaction);
    const modelo = await Modelo.create(
      {
        comercioId,
        numero,
        tipoId: tipo.id,
        nombre: nombreManual || armarNombre(ctx, tipo, opcionIds),
        nombreAuto: !nombreManual,
        precio: importe(datos.precio, 'Precio'),
        precioOferta: validarOferta(datos.precioOferta, importe(datos.precio, 'Precio')),
        genero: datos.genero === undefined ? 'mujer' : validarGenero(datos.genero),
        costo: puedeVerCostos ? importe(datos.costo, 'Costo', { nulo: true }) : null,
        ubicacion: textoOpcional(datos.ubicacion, 80),
        notas: textoOpcional(datos.notas, 2000),
        creadoPorId: usuarioId,
      },
      { transaction }
    );
    await ModeloOpcion.bulkCreate(opcionIds.map((opcionId) => ({ modeloId: modelo.id, opcionId })), { transaction });
    await cargarGrilla(ctx, modelo, grilla, usuarioId, transaction, { nota: 'Carga inicial' });
    return modelo;
  });
}

async function modeloDelComercio(comercioId, modeloId, transaction) {
  const modelo = await Modelo.findOne({ where: conComercio(comercioId, { id: modeloId }), transaction });
  if (!modelo) throw AppError.notFound('Producto no encontrado');
  return modelo;
}

async function editar(comercioId, modeloId, datos, permisos, usuarioId = null) {
  return sequelize.transaction(async (transaction) => {
    const ctx = await contexto(comercioId, transaction);
    const modelo = await modeloDelComercio(comercioId, modeloId, transaction);
    const campos = {};

    if (datos.precio !== undefined) {
      const precio = importe(datos.precio, 'Precio');
      if (precio !== Number(modelo.precio)) {
        if (!permisos.includes('cambiar_precios')) throw AppError.forbidden('No tenés permiso para cambiar precios');
        campos.precio = precio;
        await HistorialPrecio.create(
          { comercioId, modeloId: modelo.id, anterior: modelo.precio, nuevo: precio, usuarioId, motivo: 'Edición' },
          { transaction }
        );
      }
    }
    if (datos.precioOferta !== undefined) {
      const precio = campos.precio ?? Number(modelo.precio);
      const nueva = importe(datos.precioOferta, 'Precio de oportunidad', { nulo: true });
      const actual = modelo.precioOferta === null ? null : Number(modelo.precioOferta);
      if (nueva !== actual) {
        if (!permisos.includes('cambiar_precios')) throw AppError.forbidden('No tenés permiso para cambiar precios');
        campos.precioOferta = validarOferta(nueva, precio);
      }
    }
    if (datos.genero !== undefined) campos.genero = validarGenero(datos.genero);
    if (datos.costo !== undefined) {
      if (!permisos.includes('ver_costos')) throw AppError.forbidden('No tenés permiso para cambiar costos');
      campos.costo = importe(datos.costo, 'Costo', { nulo: true });
    }
    if (datos.ubicacion !== undefined) campos.ubicacion = textoOpcional(datos.ubicacion, 80);
    if (datos.notas !== undefined) campos.notas = textoOpcional(datos.notas, 2000);
    if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);

    const tipo = await tipoDelComercio(comercioId, datos.tipoId !== undefined ? datos.tipoId : modelo.tipoId, transaction);
    campos.tipoId = tipo.id;

    let opcionIds;
    if (datos.opciones !== undefined) {
      opcionIds = validarOpciones(ctx, datos.opciones);
      await ModeloOpcion.destroy({ where: { modeloId: modelo.id }, transaction });
      await ModeloOpcion.bulkCreate(opcionIds.map((opcionId) => ({ modeloId: modelo.id, opcionId })), { transaction });
    } else {
      opcionIds = (await ModeloOpcion.findAll({ where: { modeloId: modelo.id }, transaction })).map((o) => o.opcionId);
    }

    // Nombre: si mandan uno, queda fijo; si piden automático (o ya lo era), se recalcula.
    const nombreManual = textoOpcional(datos.nombre, 160);
    if (datos.nombreAuto === true || (!nombreManual && modelo.nombreAuto)) {
      campos.nombreAuto = true;
      campos.nombre = armarNombre(ctx, tipo, opcionIds);
    } else if (nombreManual) {
      campos.nombreAuto = false;
      campos.nombre = nombreManual;
    }

    await modelo.update(campos, { transaction });
    return modelo;
  });
}

/** Suma mercadería a un modelo existente (grilla de cantidades). */
async function cargarStock(comercioId, usuarioId, modeloId, grilla) {
  if (!Array.isArray(grilla) || grilla.length === 0) throw AppError.badRequest('No hay cantidades para cargar');
  return sequelize.transaction(async (transaction) => {
    const ctx = await contexto(comercioId, transaction);
    const modelo = await modeloDelComercio(comercioId, modeloId, transaction);
    const usaAtributos = Boolean(ctx.comercio.atributo1Nombre || ctx.comercio.atributo2Nombre);
    await cargarGrilla(ctx, modelo, usaAtributos ? grilla : [{ cantidad: grilla[0].cantidad }], usuarioId, transaction);
    return modelo;
  });
}

/**
 * Duplica un modelo para cargar uno parecido: mismo tipo, precio,
 * características, fotos y combinaciones de talle/color, con número nuevo
 * y stock en cero.
 */
async function duplicar(comercioId, usuarioId, modeloId) {
  return sequelize.transaction(async (transaction) => {
    const ctx = await contexto(comercioId, transaction);
    const original = await Modelo.findOne({
      where: conComercio(comercioId, { id: modeloId }),
      include: [
        { model: Variante, as: 'variantes' },
        { model: Foto, as: 'fotos' },
        { model: ModeloOpcion, as: 'opciones' },
      ],
      transaction,
    });
    if (!original) throw AppError.notFound('Producto no encontrado');
    const numero = await siguienteNumero(comercioId, transaction);
    const copia = await Modelo.create(
      {
        comercioId,
        numero,
        tipoId: original.tipoId,
        nombre: original.nombre,
        nombreAuto: original.nombreAuto,
        precio: original.precio,
        genero: original.genero,
        costo: original.costo,
        ubicacion: original.ubicacion,
        notas: original.notas,
        creadoPorId: usuarioId,
      },
      { transaction }
    );
    await ModeloOpcion.bulkCreate(original.opciones.map((o) => ({ modeloId: copia.id, opcionId: o.opcionId })), { transaction });
    await Foto.bulkCreate(original.fotos.map((f) => ({ comercioId, modeloId: copia.id, clave: f.clave, orden: f.orden, colorId: f.colorId, tipo: f.tipo })), { transaction });
    await cargarGrilla(
      ctx,
      copia,
      original.variantes.filter((v) => v.activo).map((v) => ({ valor1Id: v.valor1Id, valor2Id: v.valor2Id, cantidad: 0 })),
      usuarioId,
      transaction
    );
    return copia;
  });
}

// --- Fotos ---------------------------------------------------------------------------
async function validarColor(comercioId, colorId) {
  if (colorId === null || colorId === undefined || colorId === '') return null;
  const valor = await ValorAtributo.findOne({ where: conComercio(comercioId, { id: Number(colorId) }) });
  if (!valor) throw AppError.badRequest('Ese color no existe');
  return valor.id;
}

async function agregarFoto(comercioId, modeloId, archivo, colorId = null) {
  const modelo = await modeloDelComercio(comercioId, modeloId);
  if (!archivo || !archivo.buffer) throw AppError.badRequest('Falta la foto');
  const extension = almacenamiento.detectarTipo(archivo.buffer);
  if (!extension) throw AppError.badRequest('Tiene que ser una foto JPG, PNG o WEBP, o un video MP4 o WEBM', 'FOTO_INVALIDA');
  const esVideo = extension === 'mp4' || extension === 'webm';
  if (!esVideo && archivo.buffer.length > almacenamiento.LIMITE_BYTES_FOTO) throw AppError.badRequest('La foto pesa más de 6 MB', 'FOTO_GRANDE');
  const color = await validarColor(comercioId, colorId);
  const cantidad = await Foto.count({ where: { modeloId: modelo.id } });
  if (cantidad >= 12) throw AppError.badRequest('Máximo 12 fotos y videos por producto');
  const clave = await almacenamiento.guardar(archivo.buffer, extension, comercioId);
  const foto = await Foto.create({ comercioId, modeloId: modelo.id, clave, orden: cantidad, colorId: color, tipo: esVideo ? 'video' : 'foto' });
  return { id: foto.id, url: almacenamiento.url(clave), tipo: foto.tipo, colorId: foto.colorId };
}

/** Asigna una foto o video a un color (o a todos si colorId es null). */
async function colorDeFoto(comercioId, modeloId, fotoId, colorId) {
  const foto = await Foto.findOne({ where: conComercio(comercioId, { id: fotoId, modeloId }) });
  if (!foto) throw AppError.notFound('Foto no encontrada');
  await foto.update({ colorId: await validarColor(comercioId, colorId) });
}

async function borrarFoto(comercioId, modeloId, fotoId) {
  const foto = await Foto.findOne({ where: conComercio(comercioId, { id: fotoId, modeloId }) });
  if (!foto) throw AppError.notFound('Foto no encontrada');
  await foto.destroy();
  // Un modelo duplicado comparte el archivo: solo se borra si nadie más lo usa.
  const enUso = await Foto.count({ where: conComercio(comercioId, { clave: foto.clave }) });
  if (!enUso) await almacenamiento.borrar(foto.clave);
}

/** Pone una foto como principal (primera). */
async function fotoPrincipal(comercioId, modeloId, fotoId) {
  const fotos = await Foto.findAll({ where: conComercio(comercioId, { modeloId }), order: [['orden', 'ASC'], ['id', 'ASC']] });
  if (!fotos.some((f) => f.id === fotoId)) throw AppError.notFound('Foto no encontrada');
  const ordenadas = [fotos.find((f) => f.id === fotoId), ...fotos.filter((f) => f.id !== fotoId)];
  await sequelize.transaction(async (transaction) => {
    for (const [i, f] of ordenadas.entries()) await f.update({ orden: i }, { transaction });
  });
}

// --- Ficha -----------------------------------------------------------------------------
function codigoBase(comercio, numero) {
  return String(numero).padStart(comercio.digitosModelo, '0');
}

async function ficha(comercioId, modeloId, { puedeVerCostos }) {
  const ctx = await contexto(comercioId);
  const modelo = await Modelo.findOne({
    where: conComercio(comercioId, { id: modeloId }),
    include: [
      { model: TipoProducto, as: 'tipo', attributes: ['id', 'nombre'] },
      { model: Variante, as: 'variantes' },
      { model: Foto, as: 'fotos' },
      { model: ModeloOpcion, as: 'opciones' },
    ],
  });
  if (!modelo) throw AppError.notFound('Producto no encontrado');

  const opciones = modelo.opciones
    .map((mo) => ctx.opciones.get(mo.opcionId))
    .filter(Boolean)
    .map((o) => ({ id: o.id, nombre: o.nombre, caracteristicaId: o.caracteristicaId, caracteristica: ctx.caracteristicas.get(o.caracteristicaId).nombre }));

  const valor = (id) => (id ? ctx.valores.get(id) : null);
  const variantes = modelo.variantes
    .filter((v) => v.activo)
    .map((v) => ({
      id: v.id,
      codigo: v.codigo,
      stock: v.stock,
      valor1: valor(v.valor1Id) && { id: v.valor1Id, nombre: valor(v.valor1Id).nombre, codigo: valor(v.valor1Id).codigo, orden: valor(v.valor1Id).orden },
      valor2: valor(v.valor2Id) && { id: v.valor2Id, nombre: valor(v.valor2Id).nombre, codigo: valor(v.valor2Id).codigo, colorHex: valor(v.valor2Id).colorHex, orden: valor(v.valor2Id).orden },
    }))
    .sort((a, b) => (a.valor1?.orden ?? 0) - (b.valor1?.orden ?? 0) || (a.valor2?.orden ?? 0) - (b.valor2?.orden ?? 0));

  return {
    id: modelo.id,
    numero: modelo.numero,
    codigoBase: codigoBase(ctx.comercio, modelo.numero),
    nombre: modelo.nombre,
    nombreAuto: modelo.nombreAuto,
    tipo: modelo.tipo,
    precio: Number(modelo.precio),
    precioOferta: ofertaDe(modelo),
    precioVenta: precioVigente(modelo),
    genero: modelo.genero,
    nuevo: esNuevo(modelo.createdAt),
    ...(puedeVerCostos ? { costo: modelo.costo === null ? null : Number(modelo.costo) } : {}),
    ubicacion: modelo.ubicacion,
    notas: modelo.notas,
    activo: modelo.activo,
    opciones,
    fotos: modelo.fotos.sort((a, b) => a.orden - b.orden || a.id - b.id).map((f) => ({ id: f.id, url: almacenamiento.url(f.clave), tipo: f.tipo || 'foto', colorId: f.colorId || null })),
    variantes,
    stockTotal: variantes.reduce((s, v) => s + v.stock, 0),
  };
}

// --- Cambio de precios en grupo -------------------------------------------------------
/**
 * Calcula (y si confirmar=true, aplica) un cambio de precio a varios modelos.
 *   modo 'porcentaje': +10 = sube 10% · -15 = baja 15%
 *   modo 'monto':      suma o resta un monto fijo
 *   modo 'fijo':       pone todos al mismo precio
 * redondeo: múltiplo al que se redondea (0 = sin redondeo; 100 -> $14.380 pasa a $14.400).
 */
function nuevoPrecio(anterior, modo, valor, redondeo) {
  let p = anterior;
  if (modo === 'porcentaje') p = anterior * (1 + valor / 100);
  else if (modo === 'monto') p = anterior + valor;
  else if (modo === 'fijo') p = valor;
  if (redondeo > 0) p = Math.round(p / redondeo) * redondeo;
  return Math.max(0, Math.round(p * 100) / 100);
}

async function cambiarPrecios(comercioId, usuarioId, datos) {
  const ids = [...new Set((Array.isArray(datos.ids) ? datos.ids : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  if (ids.length === 0) throw AppError.badRequest('No hay productos elegidos');
  if (ids.length > 5000) throw AppError.badRequest('Demasiados productos de una vez');
  const modo = datos.modo;
  if (!['porcentaje', 'monto', 'fijo'].includes(modo)) throw AppError.badRequest('Elegí cómo cambiar el precio');
  const valor = Number(datos.valor);
  if (!Number.isFinite(valor) || (modo === 'fijo' && valor < 0) || (modo === 'porcentaje' && valor <= -100)) throw AppError.badRequest('Valor inválido');
  const redondeo = [0, 10, 50, 100, 500, 1000].includes(Number(datos.redondeo)) ? Number(datos.redondeo) : 0;
  const motivo = textoOpcional(datos.motivo, 160);

  const ejecutar = async (transaction) => {
    const modelos = await Modelo.findAll({
      where: conComercio(comercioId, { id: ids }),
      attributes: ['id', 'numero', 'nombre', 'precio'],
      order: [['numero', 'ASC']],
      transaction,
      ...(transaction ? { lock: transaction.LOCK.UPDATE } : {}),
    });
    const cambios = modelos.map((m) => ({ id: m.id, numero: m.numero, nombre: m.nombre, anterior: Number(m.precio), nuevo: nuevoPrecio(Number(m.precio), modo, valor, redondeo) }));
    if (transaction) {
      for (const c of cambios) {
        if (c.nuevo === c.anterior) continue;
        await Modelo.update({ precio: c.nuevo }, { where: { id: c.id }, transaction });
        await HistorialPrecio.create({ comercioId, modeloId: c.id, anterior: c.anterior, nuevo: c.nuevo, usuarioId, motivo: motivo || 'Cambio en grupo' }, { transaction });
      }
    }
    return { cantidad: cambios.length, cambiados: cambios.filter((c) => c.nuevo !== c.anterior).length, cambios };
  };
  return datos.confirmar ? sequelize.transaction(ejecutar) : ejecutar(null);
}

async function historialPrecios(comercioId, modeloId) {
  const filas = await HistorialPrecio.findAll({ where: conComercio(comercioId, { modeloId }), order: [['createdAt', 'DESC']], limit: 50 });
  return filas.map((h) => ({ fecha: h.createdAt, anterior: Number(h.anterior), nuevo: Number(h.nuevo), motivo: h.motivo }));
}

module.exports = {
  cambiarPrecios,
  historialPrecios,
  nuevoPrecio,
  contexto,
  modeloDelComercio,
  cargarGrilla,
  crear,
  editar,
  cargarStock,
  duplicar,
  agregarFoto,
  colorDeFoto,
  borrarFoto,
  fotoPrincipal,
  ficha,
  codigoBase,
  // exportadas para tests
  armarNombre,
};
