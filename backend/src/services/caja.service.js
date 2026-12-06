const { Op } = require('sequelize');
const { sequelize, Caja, Venta, VentaPago, MedioPago, MovimientoDinero, Usuario } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');

/**
 * Caja del local: se abre con el efectivo que hay, durante el día se anotan
 * ventas y entradas/salidas de plata, y al cerrar se cuenta el efectivo y se
 * compara con lo que debería haber.
 */
const redondear = (n) => Math.round(n * 100) / 100;

function monto(valor, { permitirCero = false } = {}) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n < 0 || (!permitirCero && n === 0) || n > 1e10) throw AppError.badRequest('Monto inválido');
  return redondear(n);
}
const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null);

// --- Formas de pago -------------------------------------------------------------------
async function medios(comercioId, { soloActivos = false } = {}) {
  const filas = await MedioPago.findAll({
    where: conComercio(comercioId, soloActivos ? { activo: true } : {}),
    order: [['orden', 'ASC'], ['id', 'ASC']],
  });
  return filas.map((m) => ({ id: m.id, nombre: m.nombre, esEfectivo: m.esEfectivo, activo: m.activo, orden: m.orden }));
}

async function guardarMedio(comercioId, id, datos = {}) {
  const nombre = texto(datos.nombre, 40);
  if (!nombre) throw AppError.badRequest('Poné un nombre');
  const campos = { nombre };
  if (datos.esEfectivo !== undefined) campos.esEfectivo = Boolean(datos.esEfectivo);
  if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);
  if (datos.orden !== undefined && Number.isInteger(Number(datos.orden))) campos.orden = Number(datos.orden);
  if (id) {
    const medio = await MedioPago.findOne({ where: conComercio(comercioId, { id }) });
    if (!medio) throw AppError.notFound('Forma de pago no encontrada');
    await medio.update(campos);
    return medio;
  }
  const ultimo = await MedioPago.max('orden', { where: conComercio(comercioId) });
  return MedioPago.create({ comercioId, orden: (ultimo || 0) + 1, ...campos });
}

// --- Caja -----------------------------------------------------------------------------
async function abierta(comercioId, transaction) {
  return Caja.findOne({ where: conComercio(comercioId, { cerradaEn: null }), transaction });
}

/** Cuentas de una caja: ventas por forma de pago, entradas, salidas y efectivo esperado. */
async function calcular(comercioId, caja, transaction) {
  const listaMedios = await MedioPago.findAll({ where: conComercio(comercioId), transaction });
  const medioPorId = new Map(listaMedios.map((m) => [m.id, m]));

  const pagos = await VentaPago.findAll({
    include: [{ model: Venta, as: 'venta', attributes: ['id', 'anuladaEn'], where: conComercio(comercioId, { cajaId: caja.id }) }],
    transaction,
  });
  const ventasIds = new Set();
  const porMedio = new Map();
  const sumar = (medioId, campo, valor) => {
    if (!porMedio.has(medioId)) porMedio.set(medioId, { ventas: 0, ingresos: 0, egresos: 0 });
    porMedio.get(medioId)[campo] = redondear(porMedio.get(medioId)[campo] + valor);
  };
  for (const p of pagos) {
    ventasIds.add(p.venta.id);
    sumar(p.medioPagoId, 'ventas', Number(p.monto));
  }
  const cantidadVentas = await Venta.count({ where: conComercio(comercioId, { cajaId: caja.id, anuladaEn: null }), transaction });

  const movimientos = await MovimientoDinero.findAll({
    where: conComercio(comercioId, { cajaId: caja.id }),
    include: [{ model: Usuario, as: 'usuario', attributes: ['nombre'] }],
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
    transaction,
  });
  for (const m of movimientos) sumar(m.medioPagoId, m.tipo === 'ingreso' ? 'ingresos' : 'egresos', Number(m.monto));

  let efectivoEsperado = Number(caja.montoInicial);
  const detalle = [];
  for (const [medioId, t] of porMedio) {
    const medio = medioPorId.get(medioId);
    const neto = redondear(t.ventas + t.ingresos - t.egresos);
    if (medio && medio.esEfectivo) efectivoEsperado += neto;
    detalle.push({ medioPagoId: medioId, medio: medio ? medio.nombre : 'Sin forma de pago', esEfectivo: Boolean(medio && medio.esEfectivo), ...t, neto });
  }
  detalle.sort((a, b) => Number(b.esEfectivo) - Number(a.esEfectivo) || b.neto - a.neto);

  return {
    montoInicial: Number(caja.montoInicial),
    cantidadVentas,
    totalVentas: redondear(detalle.reduce((s, d) => s + d.ventas, 0)),
    totalIngresos: redondear(detalle.reduce((s, d) => s + d.ingresos, 0)),
    totalEgresos: redondear(detalle.reduce((s, d) => s + d.egresos, 0)),
    efectivoEsperado: redondear(efectivoEsperado),
    porMedio: detalle,
    movimientos: movimientos.map((m) => ({
      id: m.id,
      fecha: m.createdAt,
      tipo: m.tipo,
      concepto: m.concepto,
      monto: Number(m.monto),
      medio: medioPorId.get(m.medioPagoId) ? medioPorId.get(m.medioPagoId).nombre : null,
      usuario: m.usuario ? m.usuario.nombre : null,
      automatico: Boolean(m.ventaId || m.compraId),
    })),
  };
}

async function nombre(comercioId, usuarioId) {
  if (!usuarioId) return null;
  const u = await Usuario.findOne({ where: conComercio(comercioId, { id: usuarioId }), attributes: ['nombre'] });
  return u ? u.nombre : null;
}

/** Estado actual: si hay caja abierta, con sus cuentas al momento. */
async function estado(comercioId) {
  const caja = await abierta(comercioId);
  if (!caja) {
    const ultima = await Caja.findOne({ where: conComercio(comercioId, { cerradaEn: { [Op.ne]: null } }), order: [['cerradaEn', 'DESC']] });
    return { abierta: false, ultimoCierre: ultima ? { fecha: ultima.cerradaEn, contado: Number(ultima.contado) } : null };
  }
  return {
    abierta: true,
    id: caja.id,
    abiertaEn: caja.abiertaEn,
    abiertaPor: await nombre(comercioId, caja.abiertaPorId),
    ...(await calcular(comercioId, caja)),
  };
}

async function abrir(comercioId, usuarioId, datos = {}) {
  const montoInicial = monto(datos.montoInicial ?? 0, { permitirCero: true });
  try {
    return await sequelize.transaction(async (transaction) => {
      if (await abierta(comercioId, transaction)) throw AppError.conflict('Ya hay una caja abierta', 'CAJA_ABIERTA');
      return Caja.create({ comercioId, abiertaPorId: usuarioId, abiertaEn: new Date(), montoInicial, notas: texto(datos.notas, 200) }, { transaction });
    });
  } catch (err) {
    // El índice único evita dos cajas abiertas aunque se toque dos veces a la vez.
    if (err.name === 'SequelizeUniqueConstraintError') throw AppError.conflict('Ya hay una caja abierta', 'CAJA_ABIERTA');
    throw err;
  }
}

/** Entrada o salida de plata (gastos, retiros, aportes...). Si hay caja abierta queda en ella. */
async function movimiento(comercioId, usuarioId, datos = {}, extra = {}) {
  if (!['ingreso', 'egreso'].includes(datos.tipo)) throw AppError.badRequest('Elegí si entra o sale plata');
  const concepto = texto(datos.concepto, 160);
  if (!concepto) throw AppError.badRequest('Contá de qué es el movimiento');
  const valor = monto(datos.monto);
  const medioPagoId = Number(datos.medioPagoId);
  const medio = await MedioPago.findOne({ where: conComercio(comercioId, { id: medioPagoId }), transaction: extra.transaction });
  if (!medio) throw AppError.badRequest('Elegí la forma de pago');
  const caja = await abierta(comercioId, extra.transaction);
  return MovimientoDinero.create(
    { comercioId, tipo: datos.tipo, concepto, monto: valor, medioPagoId, cajaId: caja ? caja.id : null, usuarioId, compraId: extra.compraId || null },
    { transaction: extra.transaction }
  );
}

async function cerrar(comercioId, usuarioId, datos = {}) {
  const contado = monto(datos.contado, { permitirCero: true });
  return sequelize.transaction(async (transaction) => {
    const caja = await Caja.findOne({ where: conComercio(comercioId, { cerradaEn: null }), lock: transaction.LOCK.UPDATE, transaction });
    if (!caja) throw AppError.conflict('No hay ninguna caja abierta', 'SIN_CAJA');
    const cuentas = await calcular(comercioId, caja, transaction);
    const notas = [caja.notas, texto(datos.notas, 200)].filter(Boolean).join(' · ') || null;
    await caja.update(
      {
        cerradaPorId: usuarioId,
        cerradaEn: new Date(),
        esperado: cuentas.efectivoEsperado,
        contado,
        diferencia: redondear(contado - cuentas.efectivoEsperado),
        resumen: { ...cuentas, movimientos: undefined },
        notas,
      },
      { transaction }
    );
    return { id: caja.id, esperado: cuentas.efectivoEsperado, contado, diferencia: redondear(contado - cuentas.efectivoEsperado) };
  });
}

async function historial(comercioId, limite = 30) {
  const cajas = await Caja.findAll({
    where: conComercio(comercioId, { cerradaEn: { [Op.ne]: null } }),
    include: [
      { model: Usuario, as: 'abiertaPor', attributes: ['nombre'] },
      { model: Usuario, as: 'cerradaPor', attributes: ['nombre'] },
    ],
    order: [['cerradaEn', 'DESC']],
    limit: Math.min(Number(limite) || 30, 100),
  });
  return cajas.map((c) => ({
    id: c.id,
    abiertaEn: c.abiertaEn,
    cerradaEn: c.cerradaEn,
    abiertaPor: c.abiertaPor ? c.abiertaPor.nombre : null,
    cerradaPor: c.cerradaPor ? c.cerradaPor.nombre : null,
    montoInicial: Number(c.montoInicial),
    esperado: Number(c.esperado),
    contado: Number(c.contado),
    diferencia: Number(c.diferencia),
    totalVentas: c.resumen ? c.resumen.totalVentas : null,
    cantidadVentas: c.resumen ? c.resumen.cantidadVentas : null,
    porMedio: c.resumen ? c.resumen.porMedio : [],
    notas: c.notas,
  }));
}

module.exports = { medios, guardarMedio, estado, abrir, movimiento, cerrar, historial, abierta };
