const { Op } = require('sequelize');
const { sequelize, Caja, Comercio, CuentaDestino, Venta, VentaPago, MedioPago, MovimientoDinero, Usuario } = require('../models');
const AppError = require('../utils/AppError');
const { limpiarPlanes } = require('../utils/tarjetas');
const { conComercio } = require('../utils/scopeComercio');

/**
 * Caja del local. Es automática:
 *  - Se abre sola con el primer movimiento del día (venta, gasto, cobro...),
 *    arrancando con el efectivo que quedó en el cierre anterior.
 *  - Si quedó abierta de un día anterior, se cierra sola con lo que el
 *    sistema calcula y se abre la del día.
 *  - Al cerrar, contar el efectivo es opcional: si se cuenta, se compara con
 *    lo que debería haber. Se puede anotar cuánto efectivo se retira; el resto
 *    queda para el día siguiente.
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
  return filas.map((m) => ({
    id: m.id,
    nombre: m.nombre,
    esEfectivo: m.esEfectivo,
    planes: m.planes || [],
    pideCuenta: m.pideCuenta,
    esCuentaCorriente: m.esCuentaCorriente,
    activo: m.activo,
    orden: m.orden,
  }));
}

async function guardarMedio(comercioId, id, datos = {}) {
  const nombre = texto(datos.nombre, 40);
  if (!nombre) throw AppError.badRequest('Poné un nombre');
  const campos = { nombre };
  if (datos.esEfectivo !== undefined) campos.esEfectivo = Boolean(datos.esEfectivo);
  if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);
  if (datos.pideCuenta !== undefined) campos.pideCuenta = Boolean(datos.pideCuenta);
  if (datos.planes !== undefined) campos.planes = limpiarPlanes(datos.planes);
  if (datos.orden !== undefined && Number.isInteger(Number(datos.orden))) campos.orden = Number(datos.orden);
  if (id) {
    const medio = await MedioPago.findOne({ where: conComercio(comercioId, { id }) });
    if (!medio) throw AppError.notFound('Forma de pago no encontrada');
    // La cuenta corriente no es plata: no puede ser efectivo ni llegar a una cuenta.
    if (medio.esCuentaCorriente) {
      delete campos.esEfectivo;
      delete campos.pideCuenta;
    }
    if (medio.esCuentaCorriente || medio.esEfectivo) delete campos.planes;
    await medio.update(campos);
    return medio;
  }
  const ultimo = await MedioPago.max('orden', { where: conComercio(comercioId) });
  return MedioPago.create({ comercioId, orden: (ultimo || 0) + 1, ...campos });
}

// --- Cuentas donde llegan las transferencias -------------------------------------------
async function cuentas(comercioId, { soloActivas = false } = {}) {
  const filas = await CuentaDestino.findAll({
    where: conComercio(comercioId, soloActivas ? { activo: true } : {}),
    order: [['orden', 'ASC'], ['id', 'ASC']],
  });
  return filas.map((c) => ({ id: c.id, nombre: c.nombre, detalle: c.detalle, activo: c.activo, enTienda: c.enTienda }));
}

async function guardarCuenta(comercioId, id, datos = {}) {
  const campos = {};
  if (datos.nombre !== undefined) {
    campos.nombre = texto(datos.nombre, 60);
    if (!campos.nombre) throw AppError.badRequest('Poné un nombre para la cuenta');
  }
  if (datos.detalle !== undefined) campos.detalle = texto(datos.detalle, 120);
  if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);
  if (datos.enTienda !== undefined) campos.enTienda = Boolean(datos.enTienda);
  if (id) {
    const cuenta = await CuentaDestino.findOne({ where: conComercio(comercioId, { id }) });
    if (!cuenta) throw AppError.notFound('Cuenta no encontrada');
    await cuenta.update(campos);
    return cuenta;
  }
  if (!campos.nombre) throw AppError.badRequest('Poné un nombre para la cuenta');
  const ultimo = await CuentaDestino.max('orden', { where: conComercio(comercioId) });
  return CuentaDestino.create({ comercioId, orden: (ultimo || 0) + 1, ...campos });
}

/**
 * Cuenta a la que llegó (o de la que salió) la plata. Si la forma de pago pide
 * cuenta y es un cobro, hay que elegirla (siempre que haya alguna cargada).
 */
async function validarCuenta(comercioId, medio, cuentaDestinoId, { obligatoria = true, transaction } = {}) {
  if (!medio.pideCuenta) return null;
  if (cuentaDestinoId === undefined || cuentaDestinoId === null || cuentaDestinoId === '') {
    if (!obligatoria) return null;
    const hay = await CuentaDestino.count({ where: conComercio(comercioId, { activo: true }), transaction });
    if (hay) throw AppError.badRequest(`Elegí a qué cuenta llegó ${medio.nombre.toLowerCase().startsWith('transf') ? 'la transferencia' : 'el pago'}`, 'FALTA_CUENTA');
    return null;
  }
  const cuenta = await CuentaDestino.findOne({ where: conComercio(comercioId, { id: Number(cuentaDestinoId) }), transaction });
  if (!cuenta) throw AppError.badRequest('Cuenta inválida');
  return cuenta.id;
}

// --- Caja -----------------------------------------------------------------------------
async function abierta(comercioId, transaction) {
  return Caja.findOne({ where: conComercio(comercioId, { cerradaEn: null }), transaction });
}

/** Día calendario (YYYY-MM-DD) en la zona horaria del comercio. */
function dia(fecha, zona) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona || 'America/Argentina/Buenos_Aires' }).format(new Date(fecha));
}

async function zonaDe(comercioId, transaction) {
  const c = await Comercio.findByPk(comercioId, { attributes: ['zonaHoraria'], transaction });
  return c && c.zonaHoraria;
}

/** Efectivo con el que arranca la próxima caja: lo que quedó en el último cierre. */
async function arrastre(comercioId, transaction) {
  const ultima = await Caja.findOne({ where: conComercio(comercioId, { cerradaEn: { [Op.ne]: null } }), order: [['cerradaEn', 'DESC'], ['id', 'DESC']], transaction });
  if (!ultima) return 0;
  const valor = ultima.queda ?? ultima.contado ?? ultima.esperado ?? 0;
  return Math.max(0, redondear(Number(valor)));
}

/**
 * Si la caja abierta es de un día anterior, la cierra sola con lo calculado.
 * Devuelve la caja abierta de hoy (o null si todavía no hubo movimientos).
 */
async function cerrarSiEsVieja(comercioId, transaction) {
  const caja = await abierta(comercioId, transaction);
  if (!caja) return null;
  const zona = await zonaDe(comercioId, transaction);
  if (dia(caja.abiertaEn, zona) === dia(new Date(), zona)) return caja;
  const bloqueada = await Caja.findOne({ where: { id: caja.id, cerradaEn: null }, lock: transaction.LOCK.UPDATE, transaction });
  if (bloqueada) await cerrarCaja(comercioId, bloqueada, null, { automatica: true, notas: 'Se cerró sola al día siguiente' }, transaction);
  return null;
}

/**
 * Caja de hoy: la abre sola si no hay (con lo que quedó del cierre anterior).
 * Se usa en cada venta, cobro o movimiento de plata, dentro de su transacción.
 */
async function asegurar(comercioId, usuarioId, transaction) {
  const hoy = await cerrarSiEsVieja(comercioId, transaction);
  if (hoy) return hoy;
  const montoInicial = await arrastre(comercioId, transaction);
  // ON CONFLICT: si dos ventas llegan juntas, la segunda usa la caja que abrió la primera.
  await sequelize.query(
    `INSERT INTO cajas ("comercioId", "abiertaPorId", "abiertaEn", "montoInicial", automatica, "createdAt", "updatedAt")
     VALUES (:comercioId, :usuarioId, NOW(), :montoInicial, true, NOW(), NOW())
     ON CONFLICT ("comercioId") WHERE "cerradaEn" IS NULL DO NOTHING`,
    { replacements: { comercioId, usuarioId: usuarioId || null, montoInicial }, transaction }
  );
  return abierta(comercioId, transaction);
}

/** Cuentas de una caja: ventas por forma de pago, entradas, salidas y efectivo esperado. */
async function calcular(comercioId, caja, transaction) {
  const listaMedios = await MedioPago.findAll({ where: conComercio(comercioId), transaction });
  const medioPorId = new Map(listaMedios.map((m) => [m.id, m]));

  const listaCuentas = await CuentaDestino.findAll({ where: conComercio(comercioId), transaction });
  const cuentaPorId = new Map(listaCuentas.map((c) => [c.id, c.nombre]));
  const porCuenta = new Map();
  const sumarCuenta = (cuentaId, valor) => {
    if (!cuentaId) return;
    porCuenta.set(cuentaId, redondear((porCuenta.get(cuentaId) || 0) + valor));
  };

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
    sumarCuenta(p.cuentaDestinoId, Number(p.monto));
  }
  const cantidadVentas = await Venta.count({ where: conComercio(comercioId, { cajaId: caja.id, anuladaEn: null }), transaction });

  const movimientos = await MovimientoDinero.findAll({
    where: conComercio(comercioId, { cajaId: caja.id }),
    include: [{ model: Usuario, as: 'usuario', attributes: ['nombre'] }],
    order: [['createdAt', 'ASC'], ['id', 'ASC']],
    transaction,
  });
  for (const m of movimientos) {
    sumar(m.medioPagoId, m.tipo === 'ingreso' ? 'ingresos' : 'egresos', Number(m.monto));
    sumarCuenta(m.cuentaDestinoId, (m.tipo === 'ingreso' ? 1 : -1) * Number(m.monto));
  }

  let efectivoEsperado = Number(caja.montoInicial);
  const detalle = [];
  for (const [medioId, t] of porMedio) {
    const medio = medioPorId.get(medioId);
    const neto = redondear(t.ventas + t.ingresos - t.egresos);
    if (medio && medio.esEfectivo) efectivoEsperado += neto;
    detalle.push({
      medioPagoId: medioId,
      medio: medio ? medio.nombre : 'Sin forma de pago',
      esEfectivo: Boolean(medio && medio.esEfectivo),
      esCuentaCorriente: Boolean(medio && medio.esCuentaCorriente),
      ...t,
      neto,
    });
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
    porCuenta: [...porCuenta].map(([cuentaId, monto]) => ({ cuentaId, cuenta: cuentaPorId.get(cuentaId) || '—', monto })).sort((a, b) => b.monto - a.monto),
    movimientos: movimientos.map((m) => ({
      id: m.id,
      fecha: m.createdAt,
      tipo: m.tipo,
      concepto: m.concepto,
      monto: Number(m.monto),
      medio: medioPorId.get(m.medioPagoId) ? medioPorId.get(m.medioPagoId).nombre : null,
      cuenta: m.cuentaDestinoId ? cuentaPorId.get(m.cuentaDestinoId) || null : null,
      usuario: m.usuario ? m.usuario.nombre : null,
      automatico: Boolean(m.ventaId || m.compraId || m.concepto.startsWith('Pago de cuenta corriente')),
    })),
  };
}

async function nombre(comercioId, usuarioId) {
  if (!usuarioId) return null;
  const u = await Usuario.findOne({ where: conComercio(comercioId, { id: usuarioId }), attributes: ['nombre'] });
  return u ? u.nombre : null;
}

/**
 * Estado actual. Si la caja abierta es de otro día, se cierra sola. Sin caja
 * abierta, dice con cuánto efectivo arranca la próxima (se abre sola).
 */
async function estado(comercioId) {
  const caja = await sequelize.transaction((transaction) => cerrarSiEsVieja(comercioId, transaction));
  if (!caja) {
    const ultima = await Caja.findOne({ where: conComercio(comercioId, { cerradaEn: { [Op.ne]: null } }), order: [['cerradaEn', 'DESC'], ['id', 'DESC']] });
    return {
      abierta: false,
      arrancaCon: await arrastre(comercioId),
      ultimoCierre: ultima
        ? {
            fecha: ultima.cerradaEn,
            contado: ultima.contado == null ? null : Number(ultima.contado),
            esperado: ultima.esperado == null ? null : Number(ultima.esperado),
            queda: ultima.queda == null ? null : Number(ultima.queda),
            automatica: ultima.automatica && !ultima.cerradaPorId,
          }
        : null,
    };
  }
  return {
    abierta: true,
    id: caja.id,
    abiertaEn: caja.abiertaEn,
    abiertaPor: await nombre(comercioId, caja.abiertaPorId),
    abiertaSola: Boolean(caja.automatica),
    ...(await calcular(comercioId, caja)),
  };
}

/** Abrir a mano (opcional: la caja se abre sola). Sin monto, arranca con lo que quedó. */
async function abrir(comercioId, usuarioId, datos = {}) {
  try {
    return await sequelize.transaction(async (transaction) => {
      if (await cerrarSiEsVieja(comercioId, transaction)) throw AppError.conflict('Ya hay una caja abierta', 'CAJA_ABIERTA');
      const montoInicial =
        datos.montoInicial === undefined || datos.montoInicial === null || datos.montoInicial === ''
          ? await arrastre(comercioId, transaction)
          : monto(datos.montoInicial, { permitirCero: true });
      return Caja.create({ comercioId, abiertaPorId: usuarioId, abiertaEn: new Date(), montoInicial, notas: texto(datos.notas, 200) }, { transaction });
    });
  } catch (err) {
    // El índice único evita dos cajas abiertas aunque se toque dos veces a la vez.
    if (err.name === 'SequelizeUniqueConstraintError') throw AppError.conflict('Ya hay una caja abierta', 'CAJA_ABIERTA');
    throw err;
  }
}

/** Entrada o salida de plata (gastos, retiros, aportes, cobros de deudas...). Queda en la caja del día. */
async function movimiento(comercioId, usuarioId, datos = {}, extra = {}) {
  if (!extra.transaction) return sequelize.transaction((transaction) => movimiento(comercioId, usuarioId, datos, { ...extra, transaction }));
  const { transaction } = extra;
  if (!['ingreso', 'egreso'].includes(datos.tipo)) throw AppError.badRequest('Elegí si entra o sale plata');
  const concepto = texto(datos.concepto, 160);
  if (!concepto) throw AppError.badRequest('Contá de qué es el movimiento');
  const valor = monto(datos.monto);
  const medioPagoId = Number(datos.medioPagoId);
  const medio = await MedioPago.findOne({ where: conComercio(comercioId, { id: medioPagoId }), transaction });
  if (!medio) throw AppError.badRequest('Elegí la forma de pago');
  if (medio.esCuentaCorriente) throw AppError.badRequest('La cuenta corriente no es plata: elegí cómo entra o sale el dinero');
  const cuentaDestinoId = await validarCuenta(comercioId, medio, datos.cuentaDestinoId, { obligatoria: datos.tipo === 'ingreso', transaction });
  const caja = await asegurar(comercioId, usuarioId, transaction);
  return MovimientoDinero.create(
    { comercioId, tipo: datos.tipo, concepto, monto: valor, medioPagoId, cuentaDestinoId, cajaId: caja.id, usuarioId, compraId: extra.compraId || null },
    { transaction }
  );
}

/**
 * Cierra una caja. `contado` es opcional: sin contar, se toma lo que el sistema
 * calcula. `retirado` es el efectivo que se lleva; el resto queda para mañana.
 */
async function cerrarCaja(comercioId, caja, usuarioId, { contado = null, retirado = 0, notas = null, automatica = false }, transaction) {
  const cuentas = await calcular(comercioId, caja, transaction);
  const esperado = cuentas.efectivoEsperado;
  const base = contado === null ? esperado : contado;
  if (retirado > Math.max(base, 0) + 0.009) throw AppError.badRequest(`No podés retirar más de ${base} (el efectivo que hay)`, 'RETIRO_MAYOR');
  const diferencia = contado === null ? null : redondear(contado - esperado);
  const queda = Math.max(0, redondear(base - retirado));
  await caja.update(
    {
      cerradaPorId: usuarioId,
      cerradaEn: new Date(),
      esperado,
      contado,
      diferencia,
      retirado: retirado || null,
      queda,
      automatica: automatica || caja.automatica,
      resumen: { ...cuentas, movimientos: undefined },
      notas: [caja.notas, notas].filter(Boolean).join(' · ').slice(0, 300) || null,
    },
    { transaction }
  );
  return { id: caja.id, esperado, contado, diferencia, retirado: retirado || 0, queda };
}

async function cerrar(comercioId, usuarioId, datos = {}) {
  const sinValor = (v) => v === undefined || v === null || v === '';
  const contado = sinValor(datos.contado) ? null : monto(datos.contado, { permitirCero: true });
  const retirado = sinValor(datos.retirado) ? 0 : monto(datos.retirado, { permitirCero: true });
  return sequelize.transaction(async (transaction) => {
    const caja = await Caja.findOne({ where: conComercio(comercioId, { cerradaEn: null }), lock: transaction.LOCK.UPDATE, transaction });
    if (!caja) throw AppError.conflict('No hay ninguna caja abierta', 'SIN_CAJA');
    return cerrarCaja(comercioId, caja, usuarioId, { contado, retirado, notas: texto(datos.notas, 200) }, transaction);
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
    contado: c.contado == null ? null : Number(c.contado),
    diferencia: c.diferencia == null ? null : Number(c.diferencia),
    retirado: c.retirado == null ? 0 : Number(c.retirado),
    queda: c.queda == null ? null : Number(c.queda),
    cerradaSola: Boolean(c.automatica && !c.cerradaPorId),
    totalVentas: c.resumen ? c.resumen.totalVentas : null,
    cantidadVentas: c.resumen ? c.resumen.cantidadVentas : null,
    porMedio: c.resumen ? c.resumen.porMedio : [],
    notas: c.notas,
  }));
}

module.exports = { medios, guardarMedio, cuentas, guardarCuenta, validarCuenta, estado, abrir, asegurar, movimiento, cerrar, historial, abierta };
