const { sequelize, Compra, CompraItem, Proveedor, Modelo, Variante, MovimientoDinero, MedioPago, Usuario } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { contexto, modeloDelComercio, cargarGrilla } = require('./modelos.service');
const caja = require('./caja.service');

/**
 * Compras a proveedores: suman stock (movimiento "compra"), guardan el costo
 * de cada prenda y, si se pagó en el momento, anotan la salida de plata.
 */
const redondear = (n) => Math.round(n * 100) / 100;
const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null);

// --- Proveedores ----------------------------------------------------------------------
async function proveedores(comercioId) {
  const filas = await Proveedor.findAll({ where: conComercio(comercioId), order: [['activo', 'DESC'], ['nombre', 'ASC']] });
  return filas.map((p) => ({ id: p.id, nombre: p.nombre, telefono: p.telefono, notas: p.notas, activo: p.activo }));
}

async function guardarProveedor(comercioId, id, datos = {}) {
  const nombre = texto(datos.nombre, 120);
  if (!nombre) throw AppError.badRequest('Poné el nombre del proveedor');
  const campos = { nombre, telefono: texto(datos.telefono, 40), notas: texto(datos.notas, 300) };
  if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);
  if (id) {
    const p = await Proveedor.findOne({ where: conComercio(comercioId, { id }) });
    if (!p) throw AppError.notFound('Proveedor no encontrado');
    return p.update(campos);
  }
  return Proveedor.create({ comercioId, ...campos });
}

async function pagadoDe(comercioId, ids) {
  const mapa = new Map();
  if (!ids.length) return mapa;
  const pagos = await MovimientoDinero.findAll({ where: conComercio(comercioId, { compraId: ids }), attributes: ['compraId', 'monto', 'tipo'] });
  for (const p of pagos) mapa.set(p.compraId, redondear((mapa.get(p.compraId) || 0) + (p.tipo === 'egreso' ? Number(p.monto) : -Number(p.monto))));
  return mapa;
}

/** Cuánto se compró, se pagó y se debe a cada proveedor (y a "sin proveedor"). */
async function saldos(comercioId) {
  const lista = await Compra.findAll({ where: conComercio(comercioId), attributes: ['id', 'proveedorId', 'total', 'createdAt'], order: [['createdAt', 'ASC'], ['id', 'ASC']] });
  const pagado = await pagadoDe(comercioId, lista.map((c) => c.id));
  const provs = await Proveedor.findAll({ where: conComercio(comercioId) });
  const filas = new Map(provs.map((p) => [p.id, { id: p.id, nombre: p.nombre, telefono: p.telefono, activo: p.activo, comprado: 0, pagado: 0, debe: 0, compras: 0 }]));
  filas.set(null, { id: null, nombre: 'Sin proveedor', telefono: null, activo: true, comprado: 0, pagado: 0, debe: 0, compras: 0 });
  for (const c of lista) {
    const f = filas.get(c.proveedorId) || filas.get(null);
    const total = Number(c.total);
    const pago = Math.min(total, pagado.get(c.id) || 0);
    f.comprado = redondear(f.comprado + total);
    f.pagado = redondear(f.pagado + pago);
    f.debe = redondear(f.debe + Math.max(0, total - (pagado.get(c.id) || 0)));
    f.compras += 1;
  }
  return [...filas.values()].filter((f) => f.compras > 0 || (f.activo && f.id !== null)).sort((a, b) => b.debe - a.debe || a.nombre.localeCompare(b.nombre));
}

/** Un pago a cuenta de un proveedor: se descuenta de las compras más viejas que se deben. */
async function pagarProveedor(comercioId, usuarioId, proveedorId, datos = {}) {
  const monto = redondear(Number(datos.monto));
  if (!Number.isFinite(monto) || monto <= 0) throw AppError.badRequest('Poné cuánto le pagás');
  return sequelize.transaction(async (transaction) => {
    const compras = await Compra.findAll({
      where: conComercio(comercioId, { proveedorId: proveedorId || null }),
      order: [['createdAt', 'ASC'], ['id', 'ASC']],
      transaction,
      lock: transaction.LOCK.UPDATE,
    });
    const pagado = await pagadoDe(comercioId, compras.map((c) => c.id));
    const pendientes = compras.map((c) => ({ c, debe: redondear(Number(c.total) - (pagado.get(c.id) || 0)) })).filter((x) => x.debe > 0.009);
    const deuda = redondear(pendientes.reduce((s, x) => s + x.debe, 0));
    if (monto > deuda + 0.009) throw AppError.badRequest(`Al proveedor se le debe ${deuda} como máximo`);
    let resto = monto;
    for (const { c, debe } of pendientes) {
      if (resto <= 0.009) break;
      const parte = redondear(Math.min(resto, debe));
      await caja.movimiento(comercioId, usuarioId, { tipo: 'egreso', concepto: `Pago a proveedor · compra #${c.id}`, monto: parte, medioPagoId: datos.medioPagoId, cuentaDestinoId: datos.cuentaDestinoId }, { transaction, compraId: c.id });
      resto = redondear(resto - parte);
    }
    return { pagado: monto };
  });
}

// --- Compras --------------------------------------------------------------------------
/**
 * datos: { proveedorId?, nota?, actualizarCosto?, items: [{ modeloId, valor1Id, valor2Id, cantidad, costoUnitario }],
 *          pago?: { medioPagoId, monto } }
 */
async function crear(comercioId, usuarioId, datos = {}) {
  const items = Array.isArray(datos.items) ? datos.items : [];
  if (items.length === 0) throw AppError.badRequest('Agregá al menos un producto');
  if (items.length > 500) throw AppError.badRequest('Demasiados renglones');
  for (const it of items) {
    const cantidad = Number(it.cantidad);
    const costo = Number(it.costoUnitario);
    if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 100000) throw AppError.badRequest('Revisá las cantidades');
    if (!Number.isFinite(costo) || costo < 0 || costo > 1e9) throw AppError.badRequest('Revisá los costos');
  }

  return sequelize.transaction(async (transaction) => {
    let proveedorId = null;
    if (datos.proveedorId) {
      const p = await Proveedor.findOne({ where: conComercio(comercioId, { id: Number(datos.proveedorId) }), transaction });
      if (!p) throw AppError.notFound('Proveedor no encontrado');
      proveedorId = p.id;
    }
    const compra = await Compra.create({ comercioId, proveedorId, usuarioId, total: 0, nota: texto(datos.nota, 200) }, { transaction });
    const ctx = await contexto(comercioId, transaction);
    const usaAtributos = Boolean(ctx.comercio.atributo1Nombre || ctx.comercio.atributo2Nombre);

    const modelos = new Map();
    const costosPorModelo = new Map(); // modeloId -> { unidades, monto }
    const renglones = [];
    // Ordenados por modelo para bloquear siempre en el mismo orden.
    const ordenados = [...items].sort((a, b) => Number(a.modeloId) - Number(b.modeloId));
    for (const it of ordenados) {
      const modeloId = Number(it.modeloId);
      if (!modelos.has(modeloId)) modelos.set(modeloId, await modeloDelComercio(comercioId, modeloId, transaction));
      const modelo = modelos.get(modeloId);
      const cantidad = Number(it.cantidad);
      const costoUnitario = redondear(Number(it.costoUnitario));
      const celda = usaAtributos ? { valor1Id: it.valor1Id, valor2Id: it.valor2Id, cantidad } : { cantidad };
      const [{ variante }] = await cargarGrilla(ctx, modelo, [celda], usuarioId, transaction, { tipo: 'compra', compraId: compra.id, nota: 'Compra' });
      const subtotal = redondear(cantidad * costoUnitario);
      renglones.push({ compraId: compra.id, varianteId: variante.id, cantidad, costoUnitario, subtotal });
      const c = costosPorModelo.get(modeloId) || { unidades: 0, monto: 0 };
      costosPorModelo.set(modeloId, { unidades: c.unidades + cantidad, monto: c.monto + subtotal });
    }
    await CompraItem.bulkCreate(renglones, { transaction });
    const total = redondear(renglones.reduce((s, r) => s + r.subtotal, 0));
    await compra.update({ total }, { transaction });

    if (datos.actualizarCosto) {
      for (const [modeloId, c] of costosPorModelo) {
        if (c.unidades > 0) await Modelo.update({ costo: redondear(c.monto / c.unidades) }, { where: conComercio(comercioId, { id: modeloId }), transaction });
      }
    }

    let pago = null;
    if (datos.pago && Number(datos.pago.monto) > 0) {
      pago = await caja.movimiento(
        comercioId,
        usuarioId,
        { tipo: 'egreso', concepto: `Compra #${compra.id}`, monto: datos.pago.monto, medioPagoId: datos.pago.medioPagoId },
        { transaction, compraId: compra.id }
      );
    }
    return { id: compra.id, total, unidades: renglones.reduce((s, r) => s + r.cantidad, 0), pagado: pago ? Number(pago.monto) : 0 };
  });
}

async function listar(comercioId, limite = 50) {
  const compras = await Compra.findAll({
    where: conComercio(comercioId),
    include: [
      { model: Proveedor, as: 'proveedor', attributes: ['nombre'] },
      { model: Usuario, as: 'usuario', attributes: ['nombre'] },
      { model: CompraItem, as: 'items', attributes: ['cantidad'] },
    ],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: Math.min(Number(limite) || 50, 200),
  });
  const pagos = await MovimientoDinero.findAll({ where: conComercio(comercioId, { compraId: compras.map((c) => c.id) }), attributes: ['compraId', 'monto', 'tipo'] });
  const pagado = new Map();
  for (const p of pagos) pagado.set(p.compraId, (pagado.get(p.compraId) || 0) + (p.tipo === 'egreso' ? Number(p.monto) : -Number(p.monto)));
  return compras.map((c) => ({
    id: c.id,
    fecha: c.createdAt,
    proveedor: c.proveedor ? c.proveedor.nombre : null,
    usuario: c.usuario ? c.usuario.nombre : null,
    total: Number(c.total),
    pagado: redondear(pagado.get(c.id) || 0),
    unidades: c.items.reduce((s, i) => s + i.cantidad, 0),
    nota: c.nota,
  }));
}

async function detalle(comercioId, compraId) {
  const c = await Compra.findOne({
    where: conComercio(comercioId, { id: compraId }),
    include: [
      { model: Proveedor, as: 'proveedor', attributes: ['id', 'nombre', 'telefono'] },
      { model: Usuario, as: 'usuario', attributes: ['nombre'] },
      { model: CompraItem, as: 'items', include: [{ model: Variante, as: 'variante', attributes: ['codigo', 'modeloId'] }] },
    ],
    order: [[{ model: CompraItem, as: 'items' }, 'id', 'ASC']],
  });
  if (!c) throw AppError.notFound('Compra no encontrada');
  const modelos = new Map(
    (await Modelo.findAll({ where: conComercio(comercioId, { id: [...new Set(c.items.map((i) => i.variante.modeloId))] }), attributes: ['id', 'nombre'] })).map((m) => [m.id, m.nombre])
  );
  const pagos = await MovimientoDinero.findAll({
    where: conComercio(comercioId, { compraId: c.id }),
    include: [{ model: MedioPago, as: 'medio', attributes: ['nombre'] }],
    order: [['createdAt', 'ASC']],
  });
  return {
    id: c.id,
    fecha: c.createdAt,
    proveedor: c.proveedor ? { id: c.proveedor.id, nombre: c.proveedor.nombre, telefono: c.proveedor.telefono } : null,
    usuario: c.usuario ? c.usuario.nombre : null,
    total: Number(c.total),
    nota: c.nota,
    items: c.items.map((i) => ({
      codigo: i.variante.codigo,
      modeloId: i.variante.modeloId,
      nombre: modelos.get(i.variante.modeloId) || '',
      cantidad: i.cantidad,
      costoUnitario: Number(i.costoUnitario),
      subtotal: Number(i.subtotal),
    })),
    pagos: pagos.map((p) => ({ fecha: p.createdAt, monto: Number(p.monto), medio: p.medio ? p.medio.nombre : null })),
  };
}

/** Pagar (todo o parte de) una compra después. */
async function pagar(comercioId, usuarioId, compraId, datos = {}) {
  const c = await Compra.findOne({ where: conComercio(comercioId, { id: compraId }) });
  if (!c) throw AppError.notFound('Compra no encontrada');
  const debe = redondear(Number(c.total) - ((await pagadoDe(comercioId, [c.id])).get(c.id) || 0));
  if (Number(datos.monto) > debe + 0.009) throw AppError.badRequest(`De esta compra se debe ${debe} como máximo`);
  await caja.movimiento(comercioId, usuarioId, { tipo: 'egreso', concepto: `Pago compra #${c.id}`, monto: datos.monto, medioPagoId: datos.medioPagoId }, { compraId: c.id });
  return detalle(comercioId, compraId);
}

module.exports = { saldos, pagarProveedor, proveedores, guardarProveedor, crear, listar, detalle, pagar };
