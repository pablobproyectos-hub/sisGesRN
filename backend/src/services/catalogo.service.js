const { sequelize, Comercio, TipoProducto, Caracteristica, OpcionCaracteristica, TipoCaracteristica, ValorAtributo, Variante } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { limpiarCodigoValor } = require('../utils/codigos');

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
      const nuevas = datos.opcionesNuevas.map((n) => (typeof n === 'string' ? n.trim() : '')).filter(Boolean);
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

module.exports = { obtenerConfig, guardarTipo, guardarCaracteristica, editarOpcion, guardarValor };
