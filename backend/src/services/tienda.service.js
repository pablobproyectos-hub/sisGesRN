const { Modelo, Variante } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { normalizarCodigo } = require('../utils/codigos');
const busqueda = require('./busqueda.service');
const catalogo = require('./catalogo.service');
const modelos = require('./modelos.service');
const { datosPublicos } = require('./comercios.service');
const { DIAS_NOVEDAD } = require('../utils/precios');

/** Qué hay en cada parte del menú de la tienda (solo lo que tiene stock). */
async function menu(comercioId) {
  const conStock = (await busqueda.cargarDatos(comercioId)).filter((m) => m.variantes.some((v) => v.stock > 0));
  const seccion = (genero) => {
    const lista = conStock.filter((m) => m.genero === genero || m.genero === 'unisex');
    return {
      tipos: [...new Set(lista.map((m) => m.tipoId))],
      novedades: lista.some((m) => m.nuevo),
      ofertas: lista.some((m) => m.precioOferta !== null),
    };
  };
  return { mujer: seccion('mujer'), hombre: seccion('hombre') };
}

/**
 * Catálogo público (módulo "tienda_online"). Muestra SOLO productos con
 * stock, sin costos, sin ubicación, sin notas internas y sin cantidades
 * exactas (solo "hay" o "último").
 */
async function info(comercio) {
  const config = await catalogo.obtenerConfig(comercio.id);
  return {
    comercio: datosPublicos(comercio),
    atributos: config.atributos.map((a) => ({ numero: a.numero, nombre: a.nombre, valores: a.valores.map((v) => ({ id: v.id, nombre: v.nombre, colorHex: v.colorHex || null })) })),
    tipos: config.tipos.filter((t) => t.activo !== false).map((t) => ({ id: t.id, nombre: t.nombre })),
    menu: await menu(comercio.id),
    diasNovedad: DIAS_NOVEDAD,
  };
}

async function productos(comercio, query = {}) {
  const res = await busqueda.buscarModelos(comercio.id, { ...query, conStock: '1', limite: Math.min(Number(query.limite) || 60, 120) });
  return {
    total: res.total,
    conteos: { tipos: res.conteos.tipos, v1: res.conteos.v1, v2: res.conteos.v2 },
    resultados: res.resultados.map((m) => ({
      numero: m.numero,
      codigo: m.codigoBase,
      nombre: m.nombre,
      tipo: m.tipo,
      precio: m.precioVenta,
      precioAntes: m.precioOferta === null ? null : m.precio,
      nuevo: m.nuevo,
      foto: m.foto,
    })),
  };
}

/** Producto por código: "147" (el modelo) o "0147-MN" (una variante, que queda elegida). */
async function producto(comercio, codigo) {
  const limpio = normalizarCodigo(codigo);
  if (!limpio) throw AppError.notFound('Producto no encontrado');
  let modeloId = null;
  let elegida = null;
  if (/^\d+$/.test(limpio)) {
    const m = await Modelo.findOne({ where: conComercio(comercio.id, { numero: Number(limpio), activo: true }), attributes: ['id'] });
    if (m) modeloId = m.id;
  }
  if (!modeloId) {
    const v = await Variante.findOne({ where: conComercio(comercio.id, { codigoBusqueda: limpio, activo: true }), attributes: ['id', 'modeloId'] });
    if (v) {
      modeloId = v.modeloId;
      elegida = v.id;
    }
  }
  if (!modeloId) throw AppError.notFound('Producto no encontrado');
  const f = await modelos.ficha(comercio.id, modeloId, { puedeVerCostos: false });
  if (!f.activo) throw AppError.notFound('Producto no encontrado');
  const disponibles = f.variantes.filter((v) => v.stock > 0);
  return {
    numero: f.numero,
    codigo: f.codigoBase,
    nombre: f.nombre,
    tipo: f.tipo ? f.tipo.nombre : null,
    precio: f.precioVenta,
    precioAntes: f.precioOferta === null ? null : f.precio,
    nuevo: f.nuevo,
    caracteristicas: f.opciones.map((o) => ({ caracteristica: o.caracteristica, opcion: o.nombre })),
    fotos: f.fotos.filter((x) => x.tipo !== 'video').map((x) => x.url),
    // Fotos y videos, cada uno con el color al que pertenece (null = vale para todos).
    medios: f.fotos.map((x) => ({ url: x.url, tipo: x.tipo, color: x.colorId ? ((f.variantes.map((v) => v.valor2).find((c) => c && c.id === x.colorId) || {}).nombre || null) : null })),
    hayStock: disponibles.length > 0,
    // Se devuelven TODAS las variantes activas: las agotadas se muestran tachadas ("sin stock").
    variantes: f.variantes.map((v) => ({
      codigo: v.codigo,
      agotado: v.stock <= 0,
      valor1: v.valor1 ? { nombre: v.valor1.nombre } : null,
      valor2: v.valor2 ? { nombre: v.valor2.nombre, colorHex: v.valor2.colorHex || null } : null,
      ultimo: v.stock === 1,
    })),
    elegida: elegida ? (disponibles.find((v) => v.id === elegida) || {}).codigo || null : null,
  };
}

module.exports = { info, productos, producto };
