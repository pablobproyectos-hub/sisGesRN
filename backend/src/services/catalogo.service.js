const { sequelize, Comercio, TipoProducto, Caracteristica, OpcionCaracteristica, TipoCaracteristica, ValorAtributo, Variante } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { limpiarCodigoValor } = require('../utils/codigos');
const { PLANTILLAS } = require('./plantillasCatalogo');

/**
 * Configuración del catálogo de cada comercio: tipos de producto,
 * características (con sus opciones), qué características van en cada
 * tipo, y los valores de los dos atributos de variante (ej. talles y colores).
 */

function texto(valor, campo, max = 60) {
  const t = typeof valor === 'string' ? valor.trim() : '';
  if (!t) throw AppError.badRequest(`Falta ${campo}`);
  if (t.length > max) throw AppError.badRequest(`${campo} es demasiado largo`);
  return t;
}

async function obtenerConfig(comercioId) {
  const [comercio, tipos, caracteristicas, valores] = await Promise.all([
    Comercio.findByPk(comercioId),
    TipoProducto.findAll({
      where: conComercio(comercioId),
      include: [{ model: TipoCaracteristica, as: 'caracteristicas' }],
      order: [['orden', 'ASC'], ['nombre', 'ASC']],
    }),
    Caracteristica.findAll({
      where: conComercio(comercioId),
      include: [{ model: OpcionCaracteristica, as: 'opciones' }],
      order: [['orden', 'ASC'], ['id', 'ASC']],
    }),
    ValorAtributo.findAll({ where: conComercio(comercioId), order: [['atributo', 'ASC'], ['orden', 'ASC'], ['id', 'ASC']] }),
  ]);

  const atributos = [];
  for (const n of [1, 2]) {
    const nombre = comercio[`atributo${n}Nombre`];
    if (!nombre) continue;
    atributos.push({
      numero: n,
      nombre,
      valores: valores
        .filter((v) => v.atributo === n)
        .map((v) => ({ id: v.id, nombre: v.nombre, codigo: v.codigo, colorHex: v.colorHex, orden: v.orden, activo: v.activo })),
    });
  }

  return {
    digitosModelo: comercio.digitosModelo,
    atributos,
    tipos: tipos.map((t) => ({
      id: t.id,
      nombre: t.nombre,
      orden: t.orden,
      activo: t.activo,
      talles: Array.isArray(t.tallesIds) ? t.tallesIds : [],
      caracteristicas: t.caracteristicas
        .sort((a, b) => a.orden - b.orden)
        .map((tc) => ({ caracteristicaId: tc.caracteristicaId, enNombre: tc.enNombre })),
    })),
    caracteristicas: caracteristicas.map((c) => ({
      id: c.id,
      nombre: c.nombre,
      multiple: c.multiple,
      orden: c.orden,
      activo: c.activo,
      opciones: c.opciones
        .sort((a, b) => a.orden - b.orden || a.id - b.id)
        .map((o) => ({ id: o.id, nombre: o.nombre, activo: o.activo })),
    })),
  };
}

// --- Tipos -------------------------------------------------------------------
async function validarCaracteristicas(comercioId, lista, transaction) {
  if (!Array.isArray(lista)) return [];
  const ids = lista.map((c) => Number(c.caracteristicaId));
  const existentes = await Caracteristica.count({ where: conComercio(comercioId, { id: ids }), transaction });
  if (existentes !== new Set(ids).size) throw AppError.badRequest('Alguna característica no existe');
  return lista.map((c, i) => ({ caracteristicaId: Number(c.caracteristicaId), enNombre: c.enNombre !== false, orden: i }));
}

async function guardarTipo(comercioId, tipoId, datos) {
  return sequelize.transaction(async (transaction) => {
    let tipo;
    if (tipoId) {
      tipo = await TipoProducto.findOne({ where: conComercio(comercioId, { id: tipoId }), transaction });
      if (!tipo) throw AppError.notFound('Tipo no encontrado');
    }
    const campos = {};
    if (datos.nombre !== undefined) campos.nombre = texto(datos.nombre, 'el nombre');
    if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);
    if (datos.orden !== undefined) campos.orden = Number(datos.orden) || 0;

    if (tipo) await tipo.update(campos, { transaction });
    else tipo = await TipoProducto.create({ comercioId, nombre: texto(datos.nombre, 'el nombre'), ...campos }, { transaction });

    if (datos.talles !== undefined) {
      const ids = [...new Set((Array.isArray(datos.talles) ? datos.talles : []).map(Number))];
      const validos = ids.length ? await ValorAtributo.count({ where: conComercio(comercioId, { id: ids, atributo: 1 }), transaction }) : 0;
      if (validos !== ids.length) throw AppError.badRequest('Algún talle no existe');
      await tipo.update({ tallesIds: ids }, { transaction });
    }
    if (datos.caracteristicas !== undefined) {
      const lista = await validarCaracteristicas(comercioId, datos.caracteristicas, transaction);
      await TipoCaracteristica.destroy({ where: { tipoId: tipo.id }, transaction });
      await TipoCaracteristica.bulkCreate(lista.map((c) => ({ ...c, tipoId: tipo.id })), { transaction });
    }
    return tipo;
  });
}

// --- Características y opciones -----------------------------------------------
async function guardarCaracteristica(comercioId, caracteristicaId, datos) {
  return sequelize.transaction(async (transaction) => {
    let c;
    if (caracteristicaId) {
      c = await Caracteristica.findOne({ where: conComercio(comercioId, { id: caracteristicaId }), transaction });
      if (!c) throw AppError.notFound('Característica no encontrada');
    }
    const campos = {};
    if (datos.nombre !== undefined) campos.nombre = texto(datos.nombre, 'el nombre');
    if (datos.multiple !== undefined) campos.multiple = Boolean(datos.multiple);
    if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);
    if (c) await c.update(campos, { transaction });
    else c = await Caracteristica.create({ comercioId, nombre: texto(datos.nombre, 'el nombre'), ...campos }, { transaction });

    // Opciones nuevas por nombre (las existentes se editan aparte).
    if (Array.isArray(datos.opcionesNuevas)) {
      const actuales = await OpcionCaracteristica.count({ where: { caracteristicaId: c.id }, transaction });
      // Se ignoran las repetidas (entre sí y con las que ya hay), sin importar mayúsculas.
      const existentes = new Set((await OpcionCaracteristica.findAll({ where: { caracteristicaId: c.id }, attributes: ['nombre'], transaction })).map((o) => o.nombre.toLowerCase()));
      const nuevas = [];
      for (const n of datos.opcionesNuevas.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean)) {
        if (existentes.has(n.toLowerCase())) continue;
        existentes.add(n.toLowerCase());
        nuevas.push(n);
      }
      await OpcionCaracteristica.bulkCreate(
        nuevas.map((nombre, i) => ({ comercioId, caracteristicaId: c.id, nombre: texto(nombre, 'la opción'), orden: actuales + i })),
        { transaction }
      );
    }
    return c;
  });
}

async function editarOpcion(comercioId, opcionId, datos) {
  const opcion = await OpcionCaracteristica.findOne({ where: conComercio(comercioId, { id: opcionId }) });
  if (!opcion) throw AppError.notFound('Opción no encontrada');
  const campos = {};
  if (datos.nombre !== undefined) campos.nombre = texto(datos.nombre, 'el nombre');
  if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);
  await opcion.update(campos);
  return opcion;
}

// --- Valores de atributos (talles, colores) ------------------------------------
async function guardarValor(comercioId, valorId, datos) {
  const comercio = await Comercio.findByPk(comercioId);
  let valor;
  if (valorId) {
    valor = await ValorAtributo.findOne({ where: conComercio(comercioId, { id: valorId }) });
    if (!valor) throw AppError.notFound('Valor no encontrado');
  }
  const atributo = valor ? valor.atributo : Number(datos.atributo);
  if (![1, 2].includes(atributo) || !comercio[`atributo${atributo}Nombre`]) throw AppError.badRequest('Atributo inválido');

  const campos = {};
  if (datos.nombre !== undefined) campos.nombre = texto(datos.nombre, 'el nombre', 40);
  if (datos.colorHex !== undefined) {
    if (datos.colorHex && !/^#[0-9a-fA-F]{6}$/.test(datos.colorHex)) throw AppError.badRequest('Color inválido');
    campos.colorHex = datos.colorHex || null;
  }
  if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);
  if (datos.orden !== undefined) campos.orden = Number(datos.orden) || 0;
  if (datos.codigo !== undefined) {
    const codigo = limpiarCodigoValor(datos.codigo);
    if (!codigo) throw AppError.badRequest('Falta el código (letras o números)');
    // El código forma parte de los códigos ya impresos en etiquetas: no se cambia si está en uso.
    if (valor && codigo !== valor.codigo) {
      const enUso = await Variante.count({ where: conComercio(comercioId, { [`valor${atributo}Id`]: valor.id }) });
      if (enUso) throw AppError.conflict('Ese código ya está en productos cargados y no se puede cambiar', 'CODIGO_EN_USO');
    }
    campos.codigo = codigo;
  }
  if (valor) return valor.update(campos);
  if (!campos.codigo) throw AppError.badRequest('Falta el código');
  const orden = await ValorAtributo.count({ where: conComercio(comercioId, { atributo }) });
  return ValorAtributo.create({ comercioId, atributo, orden, ...campos, nombre: texto(datos.nombre, 'el nombre', 40) });
}

// --- Plantillas y copia de tipos -------------------------------------------------
function listarPlantillas() {
  return PLANTILLAS.map((p) => ({ clave: p.clave, nombre: p.nombre, caracteristicas: p.caracteristicas.map((c) => c.nombre), talles: p.talles }));
}

async function nombreLibre(comercioId, nombre, transaction) {
  const tipos = await TipoProducto.findAll({ where: conComercio(comercioId), attributes: ['nombre'], transaction });
  if (tipos.some((t) => t.nombre.toLowerCase() === nombre.toLowerCase())) throw AppError.conflict(`Ya tenés un tipo que se llama ${nombre}`, 'TIPO_REPETIDO');
}

/** Crea un tipo con todo lo que trae la plantilla. */
async function crearDesdePlantilla(comercioId, clave) {
  const plantilla = PLANTILLAS.find((p) => p.clave === clave);
  if (!plantilla) throw AppError.notFound('Esa plantilla no existe');
  return sequelize.transaction(async (transaction) => {
    await nombreLibre(comercioId, plantilla.nombre, transaction);
    const existentes = await Caracteristica.findAll({ where: conComercio(comercioId), include: [{ model: OpcionCaracteristica, as: 'opciones' }], transaction });
    const enlaces = [];
    let orden = existentes.length;
    for (const [i, def] of plantilla.caracteristicas.entries()) {
      let c = existentes.find((x) => x.nombre.toLowerCase() === def.nombre.toLowerCase());
      if (!c) {
        c = await Caracteristica.create({ comercioId, nombre: def.nombre, multiple: Boolean(def.multiple), orden: orden++ }, { transaction });
        c.opciones = [];
        existentes.push(c);
      }
      const tiene = new Set(c.opciones.map((o) => o.nombre.toLowerCase()));
      const faltan = def.opciones.filter((o) => !tiene.has(o.toLowerCase()));
      if (faltan.length) {
        await OpcionCaracteristica.bulkCreate(faltan.map((nombre, k) => ({ comercioId, caracteristicaId: c.id, nombre, orden: c.opciones.length + k })), { transaction });
      }
      enlaces.push({ caracteristicaId: c.id, enNombre: true, orden: i });
    }
    const talles = plantilla.talles.length
      ? await ValorAtributo.findAll({ where: conComercio(comercioId, { atributo: 1, activo: true }), transaction })
      : [];
    const ids = plantilla.talles.map((n) => talles.find((v) => v.nombre.toLowerCase() === n.toLowerCase())).filter(Boolean).map((v) => v.id);
    const cantidad = await TipoProducto.count({ where: conComercio(comercioId), transaction });
    const tipo = await TipoProducto.create({ comercioId, nombre: plantilla.nombre, orden: cantidad, tallesIds: ids }, { transaction });
    await TipoCaracteristica.bulkCreate(enlaces.map((e) => ({ ...e, tipoId: tipo.id })), { transaction });
    return tipo;
  });
}

/** Copia un tipo (con sus características y talles) para ajustarlo en vez de armarlo de cero. */
async function duplicarTipo(comercioId, tipoId, nombre) {
  return sequelize.transaction(async (transaction) => {
    const original = await TipoProducto.findOne({ where: conComercio(comercioId, { id: tipoId }), include: [{ model: TipoCaracteristica, as: 'caracteristicas' }], transaction });
    if (!original) throw AppError.notFound('Tipo no encontrado');
    const nuevoNombre = texto(nombre || `Copia de ${original.nombre}`, 'el nombre');
    await nombreLibre(comercioId, nuevoNombre, transaction);
    const cantidad = await TipoProducto.count({ where: conComercio(comercioId), transaction });
    const copia = await TipoProducto.create({ comercioId, nombre: nuevoNombre, orden: cantidad, tallesIds: original.tallesIds || [] }, { transaction });
    await TipoCaracteristica.bulkCreate(original.caracteristicas.map((c) => ({ tipoId: copia.id, caracteristicaId: c.caracteristicaId, enNombre: c.enNombre, orden: c.orden })), { transaction });
    return copia;
  });
}

module.exports = { listarPlantillas, crearDesdePlantilla, duplicarTipo, obtenerConfig, guardarTipo, guardarCaracteristica, editarOpcion, guardarValor };
