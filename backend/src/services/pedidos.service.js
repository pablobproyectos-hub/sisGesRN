const crypto = require('crypto');
const { Op } = require('sequelize');
const { sequelize, Pedido, PedidoItem, Variante, Modelo, ValorAtributo, Comercio, Venta, VentaItem, VentaPago, MedioPago, MovimientoStock, MovimientoCliente, Cliente, CuentaDestino } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { precioVigente } = require('../utils/precios');
const { normalizarCodigo } = require('../utils/codigos');
const { aplicarMovimiento } = require('./stock.service');
const modelos = require('./modelos.service');
const pagos = require('./pagos.service');
const caja = require('./caja.service');
const ventas = require('./ventas.service');
const { aplicarPlan } = require('../utils/tarjetas');
const { datosPublicos } = require('./comercios.service');

/** Minutos que se aparta el stock mientras el pedido espera el pago. */
const MINUTOS_RESERVA = Number(process.env.PEDIDO_MINUTOS_RESERVA) || 60 * 24;
const redondear = (n) => Math.round(n * 100) / 100;
const num = (x) => Number(x);

function presentar(p, comercio) {
  return {
    numero: p.numero,
    token: p.token,
    estado: p.estado,
    fecha: p.createdAt,
    venceEn: p.venceEn,
    pagadoEn: p.pagadoEn,
    cliente: { nombre: p.clienteNombre, dni: p.clienteDni, telefono: p.clienteTelefono, email: p.clienteEmail },
    nota: p.nota,
    subtotal: num(p.subtotal),
    recargo: num(p.recargo),
    total: num(p.total),
    medioPago: p.medioPago,
    pagoUrl: p.pagoUrl,
    aliasPago: p.aliasPago,
    items: (p.items || []).map((i) => ({
      codigo: i.codigo,
      descripcion: i.descripcion,
      talle: i.talle,
      color: i.color,
      foto: i.foto,
      cantidad: i.cantidad,
      precioUnitario: num(i.precioUnitario),
      subtotal: num(i.subtotal),
      codigoModelo: String(i.codigo).split('-')[0],
    })),
    comercio: comercio ? datosPublicos(comercio) : undefined,
  };
}

const conItems = [{ model: PedidoItem, as: 'items' }];

/** Libera el stock de un pedido (cancelado o vencido). Dentro de una transacción. */
async function liberar(pedido, estado, transaction) {
  const items = pedido.items || (await PedidoItem.findAll({ where: { pedidoId: pedido.id }, transaction }));
  const ordenados = [...items].sort((a, b) => a.varianteId - b.varianteId);
  for (const it of ordenados) {
    await aplicarMovimiento({ comercioId: pedido.comercioId, varianteId: it.varianteId, tipo: 'liberacion', cantidad: it.cantidad, usuarioId: null, pedidoId: pedido.id, nota: `Pedido #${pedido.numero} ${estado}`, transaction });
  }
  await pedido.update({ estado }, { transaction });
}

/** Vence los pedidos sin pagar cuya reserva terminó (se llama antes de leer o crear). */
async function vencerPendientes(comercioId) {
  const vencidos = await Pedido.findAll({ where: conComercio(comercioId, { estado: 'pendiente', venceEn: { [Op.lt]: new Date() } }) });
  for (const p of vencidos) {
    await sequelize.transaction(async (transaction) => {
      const fresco = await Pedido.findByPk(p.id, { transaction, lock: transaction.LOCK.UPDATE });
      if (fresco && fresco.estado === 'pendiente') await liberar(fresco, 'vencido', transaction);
    });
  }
}

function validarCliente(c = {}) {
  const nombre = String(c.nombre || '').trim().slice(0, 100);
  const telefono = String(c.telefono || '').trim().slice(0, 40);
  const email = String(c.email || '').trim().slice(0, 120);
  if (nombre.length < 2) throw AppError.badRequest('Poné tu nombre');
  const dni = String(c.dni || '').replace(/[.\s-]/g, '');
  if (!/^\d{7,8}$/.test(dni)) throw AppError.badRequest('Poné tu DNI (7 u 8 números)');
  if (telefono.replace(/\D/g, '').length < 6) throw AppError.badRequest('Poné un teléfono para avisarte');
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw AppError.badRequest('El email no parece válido');
  return { nombre, dni, telefono, email: email || null };
}

/** Formas de pagar que elige el cliente en la tienda. */
const FORMAS = ['transferencia', 'local'];

/**
 * Qué cuenta le toca a un pedido por transferencia: los alias se van turnando (el siguiente al del
 * último pedido). Quien ya había visto uno y vuelve a armar la compra, se queda con el mismo.
 */
async function elegirCuenta(comercioId, previa, transaction) {
  const cuentas = (await CuentaDestino.findAll({ where: conComercio(comercioId, { activo: true, enTienda: true }), order: [['orden', 'ASC'], ['id', 'ASC']], transaction })).filter((c) => c.detalle);
  if (!cuentas.length) return null;
  const misma = cuentas.find((c) => c.id === previa);
  if (misma) return misma;
  const ultimo = await Pedido.findOne({ where: conComercio(comercioId, { cuentaDestinoId: { [Op.ne]: null } }), order: [['numero', 'DESC']], transaction });
  const i = cuentas.findIndex((c) => c.id === ultimo?.cuentaDestinoId);
  return cuentas[(i + 1) % cuentas.length];
}

/** El cliente rehizo la compra sin haber dicho "ya transferí": el intento anterior se cancela. */
async function reemplazar(comercio, token) {
  if (typeof token !== 'string' || !token) return null;
  const p = await Pedido.findOne({ where: conComercio(comercio.id, { token, medioPago: 'transferencia' }) });
  if (!p || ['pagado', 'entregado'].includes(p.estado)) return null;
  if (p.estado === 'pendiente') await cambiarEstado(comercio.id, { token }, 'cancelado', ['pendiente']);
  return p.cuentaDestinoId;
}

/**
 * Crea un pedido desde la tienda. Los PRECIOS salen de la base, nunca del cliente.
 * datos = { items: [{ codigo, cantidad }], cliente: { nombre, dni, telefono, email }, nota, forma, anterior }
 */
async function crear(comercio, datos = {}) {
  await vencerPendientes(comercio.id);
  const cliente = validarCliente(datos.cliente);
  const entrada = Array.isArray(datos.items) ? datos.items : [];
  if (entrada.length === 0) throw AppError.badRequest('Tu carrito está vacío');
  if (entrada.length > 50) throw AppError.badRequest('Demasiados productos');
  const pedidas = new Map(); // codigoBusqueda -> cantidad
  for (const it of entrada) {
    const codigo = normalizarCodigo(it.codigo);
    const cantidad = Number(it.cantidad);
    if (!codigo || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 20) throw AppError.badRequest('Revisá los productos y cantidades');
    pedidas.set(codigo, (pedidas.get(codigo) || 0) + cantidad);
  }
  const forma = FORMAS.includes(datos.forma) ? datos.forma : null;
  // Antes de mirar el stock: si no, el intento anterior le ocuparía la última prenda a la misma persona.
  const cuentaPrevia = await reemplazar(comercio, datos.anterior);

  const creado = await sequelize.transaction(async (transaction) => {
    const variantes = await Variante.findAll({ where: conComercio(comercio.id, { codigoBusqueda: [...pedidas.keys()], activo: true }), order: [['id', 'ASC']], lock: transaction.LOCK.UPDATE, transaction });
    if (variantes.length !== pedidas.size) throw AppError.badRequest('Alguno de los productos ya no está disponible');
    const mods = new Map((await Modelo.findAll({ where: conComercio(comercio.id, { id: [...new Set(variantes.map((v) => v.modeloId))], activo: true }), transaction })).map((m) => [m.id, m]));
    const valores = new Map((await ValorAtributo.findAll({ where: conComercio(comercio.id), attributes: ['id', 'nombre'], transaction })).map((v) => [v.id, v.nombre]));
    const fotos = new Map();
    const items = [];
    for (const v of variantes) {
      const m = mods.get(v.modeloId);
      if (!m) throw AppError.badRequest('Alguno de los productos ya no está disponible');
      const cantidad = pedidas.get(v.codigoBusqueda);
      if (v.stock < cantidad) {
        throw AppError.conflict(v.stock > 0 ? `De ${m.nombre} quedan solo ${v.stock}` : `${m.nombre} se agotó`, 'STOCK_INSUFICIENTE');
      }
      if (!fotos.has(m.id)) {
        const f = await modelos.ficha(comercio.id, m.id, { puedeVerCostos: false });
        fotos.set(m.id, (f.fotos.find((x) => x.tipo !== 'video') || {}).url || null);
      }
      const precioUnitario = precioVigente(m);
      const talle = valores.get(v.valor1Id) || null;
      const color = valores.get(v.valor2Id) || null;
      items.push({ varianteId: v.id, codigo: v.codigo, descripcion: String(m.nombre).slice(0, 200), talle, color, foto: fotos.get(m.id), cantidad, precioUnitario, subtotal: redondear(precioUnitario * cantidad) });
    }
    const subtotal = redondear(items.reduce((s, i) => s + i.subtotal, 0));
    await Comercio.findByPk(comercio.id, { transaction, lock: transaction.LOCK.UPDATE });
    const ultimo = await Pedido.max('numero', { where: conComercio(comercio.id), transaction });
    const numero = (ultimo || 0) + 1;
    const cuenta = forma === 'transferencia' ? await elegirCuenta(comercio.id, cuentaPrevia, transaction) : null;
    const pedido = await Pedido.create(
      {
        comercioId: comercio.id, numero, token: crypto.randomBytes(18).toString('base64url'), estado: 'pendiente',
        clienteNombre: cliente.nombre, clienteDni: cliente.dni, clienteTelefono: cliente.telefono, clienteEmail: cliente.email,
        nota: typeof datos.nota === 'string' ? datos.nota.trim().slice(0, 300) || null : null,
        subtotal, recargo: 0, total: subtotal, medioPago: forma || 'manual', aliasPago: cuenta?.detalle || null, cuentaDestinoId: cuenta?.id || null, venceEn: new Date(Date.now() + MINUTOS_RESERVA * 60000),
      },
      { transaction }
    );
    for (const it of items) {
      await PedidoItem.create({ ...it, pedidoId: pedido.id }, { transaction });
      await aplicarMovimiento({ comercioId: comercio.id, varianteId: it.varianteId, tipo: 'reserva', cantidad: -it.cantidad, usuarioId: null, pedidoId: pedido.id, nota: `Pedido #${numero}`, transaction });
    }
    return pedido;
  });

  // Cobro: con el proveedor "manual" no hace nada; con Mercado Pago devuelve el link de pago.
  try {
    const cobro = await pagos.iniciarPago(comercio, creado);
    await creado.update(forma ? { ...cobro, medioPago: forma } : cobro);
  } catch (err) {
    await cancelarPorToken(comercio, creado.token);
    throw err;
  }
  return porToken(comercio, creado.token);
}

async function porToken(comercio, token) {
  await vencerPendientes(comercio.id);
  const p = await Pedido.findOne({ where: conComercio(comercio.id, { token: String(token) }), include: conItems, order: [[{ model: PedidoItem, as: 'items' }, 'id', 'ASC']] });
  if (!p) throw AppError.notFound('No encontramos ese pedido');
  return presentar(p, comercio);
}

/** El cliente cancela su pedido (solo mientras no esté pagado). */
async function cancelarPorToken(comercio, token) {
  await cambiarEstado(comercio.id, { token }, 'cancelado', ['pendiente']);
  return porToken(comercio, token);
}

/** Transición de estado con el stock bien cuidado. */
async function cambiarEstado(comercioId, donde, nuevo, desde, { usuarioId = null, cobro = {} } = {}) {
  let anularVenta = null;
  await sequelize.transaction(async (transaction) => {
    const p = await Pedido.findOne({ where: conComercio(comercioId, donde), transaction, lock: transaction.LOCK.UPDATE });
    if (!p) throw AppError.notFound('Pedido no encontrado');
    if (!desde.includes(p.estado)) throw AppError.conflict(`El pedido está ${p.estado}: no se puede pasar a ${nuevo}`, 'ESTADO_INVALIDO');
    if (nuevo === 'cancelado') {
      // Si ya estaba cobrado, hay que deshacer la venta (devuelve el stock y anota la salida de plata).
      if (p.ventaId) {
        anularVenta = { ventaId: p.ventaId, numero: p.numero };
        return;
      }
      return liberar(p, 'cancelado', transaction);
    }
    if (nuevo === 'pagado') {
      const ventaId = await registrarVenta(comercioId, usuarioId, p, cobro, transaction);
      return p.update({ estado: 'pagado', pagadoEn: new Date(), ventaId }, { transaction });
    }
    await p.update({ estado: nuevo }, { transaction });
  });
  if (anularVenta) {
    await ventas.anular(comercioId, usuarioId, anularVenta.ventaId, `Pedido online #${anularVenta.numero} cancelado`);
    await Pedido.update({ estado: 'cancelado' }, { where: conComercio(comercioId, donde) });
  }
}

/**
 * Cuando se cobra un pedido online se registra una venta (canal 'online'): entra en la caja del día y en las
 * estadísticas como cualquier venta. El stock ya estaba apartado: los movimientos de reserva pasan a ser de venta.
 */
async function registrarVenta(comercioId, usuarioId, pedido, cobro, transaction) {
  const items = await PedidoItem.findAll({ where: { pedidoId: pedido.id }, order: [['varianteId', 'ASC']], transaction });
  const medios = await MedioPago.findAll({ where: conComercio(comercioId, { activo: true }), order: [['orden', 'ASC'], ['id', 'ASC']], transaction });
  let medio = cobro.medioPagoId ? medios.find((m) => m.id === Number(cobro.medioPagoId)) : null;
  if (cobro.medioPagoId && !medio) throw AppError.badRequest('Forma de pago inválida');
  if (!medio) medio = medios.find((m) => !m.esEfectivo && !m.esCuentaCorriente) || medios.find((m) => m.esEfectivo) || medios[0];
  if (!medio) throw AppError.badRequest('No hay formas de pago cargadas');
  if (medio.esCuentaCorriente) throw AppError.badRequest('Un pedido online no se puede anotar en cuenta corriente');
  const base = redondear(num(pedido.total));
  // Pago parcial: paga `entrega` ahora y el resto queda en la cuenta corriente del cliente.
  let entrega = base;
  let cliente = null;
  let medioFiado = null;
  if (cobro.entrega !== undefined && cobro.entrega !== null) {
    entrega = redondear(Number(cobro.entrega));
    if (!Number.isFinite(entrega) || entrega <= 0 || entrega > base) throw AppError.badRequest('La entrega tiene que ser mayor que cero y no pasar el total');
  }
  if (entrega < base) {
    medioFiado = medios.find((m) => m.esCuentaCorriente);
    if (!medioFiado) throw AppError.badRequest('La cuenta corriente está apagada: no se puede dejar saldo');
    cliente = await Cliente.findOne({ where: conComercio(comercioId, { id: Number(cobro.clienteId) || 0 }), transaction });
    if (!cliente) throw AppError.badRequest('Elegí a qué cliente se le anota lo que queda', 'FALTA_CLIENTE');
  }
  const plan = aplicarPlan(medio, entrega, cobro);
  const total = redondear(base + plan.recargo);
  const recargo = redondear(num(pedido.recargo) + plan.recargo);
  const cuentaDestinoId = await caja.validarCuenta(comercioId, medio, cobro.cuentaDestinoId, { obligatoria: entrega > 0, transaction });
  const cajaHoy = await caja.asegurar(comercioId, usuarioId, transaction);
  const venta = await Venta.create(
    { comercioId, usuarioId, canal: 'online', subtotal: num(pedido.subtotal), descuento: 0, recargo, total, nota: `Pedido online #${pedido.numero} · ${pedido.clienteNombre}`.slice(0, 200), cajaId: cajaHoy.id, clienteId: cliente ? cliente.id : null },
    { transaction }
  );
  await VentaItem.bulkCreate(
    items.map((i) => ({ ventaId: venta.id, varianteId: i.varianteId, codigo: i.codigo, descripcion: i.descripcion, cantidad: i.cantidad, precioUnitario: num(i.precioUnitario), subtotal: num(i.subtotal), ventaItemOrigenId: null })),
    { transaction }
  );
  if (entrega > 0) await VentaPago.create({ ventaId: venta.id, medioPagoId: medio.id, monto: redondear(entrega + plan.recargo), cuentaDestinoId, tarjeta: plan.tarjeta, cuotas: plan.cuotas }, { transaction });
  if (medioFiado) {
    const resto = redondear(base - entrega);
    await VentaPago.create({ ventaId: venta.id, medioPagoId: medioFiado.id, monto: resto }, { transaction });
    await MovimientoCliente.create(
      { comercioId, clienteId: cliente.id, tipo: 'compra', monto: resto, concepto: `Compra · venta #${venta.id}`, fecha: new Date(), ventaId: venta.id, usuarioId },
      { transaction }
    );
  }
  if (plan.recargo) await pedido.update({ recargo, total }, { transaction });
  await MovimientoStock.update({ tipo: 'venta', ventaId: venta.id }, { where: { pedidoId: pedido.id, tipo: 'reserva' }, transaction });
  return venta.id;
}

// --- Panel del local ----------------------------------------------------------------------
async function listar(comercioId, { estado } = {}) {
  await vencerPendientes(comercioId);
  const where = conComercio(comercioId, estado ? { estado } : {});
  const filas = await Pedido.findAll({ where, include: conItems, order: [['createdAt', 'DESC']], limit: 100 });
  // Lo que quedó a cuenta en cada pedido, para saberlo al entregar.
  const fiados = await VentaPago.findAll({
    where: { ventaId: filas.map((p) => p.ventaId).filter(Boolean) },
    include: [{ model: Venta, as: 'venta', attributes: [], required: true, where: conComercio(comercioId, { anuladaEn: null }) }],
  });
  const cc = new Set((await MedioPago.findAll({ where: conComercio(comercioId, { esCuentaCorriente: true }) })).map((m) => m.id));
  const deuda = new Map(fiados.filter((f) => cc.has(f.medioPagoId)).map((f) => [f.ventaId, num(f.monto)]));
  return filas.map((p) => ({ ...presentar(p), cuentaDestinoId: p.cuentaDestinoId, aCuenta: deuda.get(p.ventaId) || 0 }));
}
/** Para el aviso del panel: cuántos pedidos esperan pago y cuántos están pagados por entregar. */
async function resumen(comercioId) {
  await vencerPendientes(comercioId);
  const [pendientes, porEntregar] = await Promise.all([
    Pedido.count({ where: conComercio(comercioId, { estado: 'pendiente' }) }),
    Pedido.count({ where: conComercio(comercioId, { estado: 'pagado' }) }),
  ]);
  return { pendientes, porEntregar };
}
const marcarPagado = (comercioId, usuarioId, numero, cobro = {}) => cambiarEstado(comercioId, { numero }, 'pagado', ['pendiente'], { usuarioId, cobro });
const marcarEntregado = (comercioId, numero) => cambiarEstado(comercioId, { numero }, 'entregado', ['pagado']);
const cancelar = (comercioId, usuarioId, numero) => cambiarEstado(comercioId, { numero }, 'cancelado', ['pendiente', 'pagado'], { usuarioId });

module.exports = { resumen, crear, porToken, cancelarPorToken, listar, marcarPagado, marcarEntregado, cancelar, vencerPendientes };
