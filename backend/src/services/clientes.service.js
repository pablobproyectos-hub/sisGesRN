const { QueryTypes } = require('sequelize');
const { sequelize, Cliente, MovimientoCliente, MovimientoDinero, MedioPago, CuentaDestino, Usuario } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const caja = require('./caja.service');

/**
 * Clientes con cuenta corriente (fiado). El saldo es la suma de sus
 * movimientos: compras a cuenta suben la deuda, pagos la bajan, y los
 * ajustes sirven para corregir o cargar el saldo que traían de antes.
 */
const redondear = (n) => Math.round(n * 100) / 100;
const texto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) || null : v == null ? null : String(v).trim().slice(0, max) || null);
const soloDigitos = (v) => String(v || '').replace(/\D/g, '');

function montoValido(valor, { conSigno = false } = {}) {
  const n = Number(valor);
  if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 1e10 || (!conSigno && n < 0)) throw AppError.badRequest('Monto inválido');
  return redondear(n);
}

/** Fecha opcional (para cargar movimientos viejos). No puede ser futura. */
function fechaValida(valor) {
  if (valor === undefined || valor === null || valor === '') return new Date();
  const f = new Date(/^\d{4}-\d{2}-\d{2}$/.test(String(valor)) ? `${valor}T12:00:00` : valor);
  if (Number.isNaN(f.getTime()) || f.getFullYear() < 2000) throw AppError.badRequest('Fecha inválida');
  if (f.getTime() > Date.now() + 60 * 1000) throw AppError.badRequest('La fecha no puede ser futura');
  return f;
}

const fila = (r) => ({
  id: r.id,
  nombre: r.nombre,
  telefono: r.telefono,
  dni: r.dni,
  notas: r.notas,
  activo: r.activo,
  saldo: redondear(Number(r.saldo || 0)),
  ultimoPago: r.ultimoPago ? { fecha: r.ultimoPago, monto: redondear(-Number(r.montoUltimoPago || 0)) } : null,
  ultimaCompra: r.ultimaCompra || null,
  desde: r.desde || null,
});

/**
 * Lista de clientes con su saldo.
 *   buscar: nombre, DNI o teléfono · deben: solo los que deben
 *   orden: 'deuda' (más deuda primero) | 'nombre' | 'antiguedad' (los que hace más que no pagan)
 */
async function listar(comercioId, { buscar, deben, orden = 'deuda', inactivos } = {}) {
  const condiciones = ['c."comercioId" = :comercioId'];
  const reemplazos = { comercioId };
  if (!inactivos) condiciones.push('c.activo = true');
  const q = typeof buscar === 'string' ? buscar.trim().slice(0, 60) : '';
  if (q) {
    reemplazos.like = `%${q.replace(/[%_\\]/g, (x) => `\\${x}`)}%`;
    const digitos = soloDigitos(q);
    if (digitos.length >= 3) {
      reemplazos.digitos = `%${digitos}%`;
      condiciones.push(`(c.nombre ILIKE :like OR regexp_replace(COALESCE(c.dni, ''), '\\D', '', 'g') LIKE :digitos OR regexp_replace(COALESCE(c.telefono, ''), '\\D', '', 'g') LIKE :digitos)`);
    } else condiciones.push('c.nombre ILIKE :like');
  }
  const filas = await sequelize.query(
    `SELECT c.id, c.nombre, c.telefono, c.dni, c.notas, c.activo,
            COALESCE(SUM(m.monto), 0) AS saldo,
            MAX(m.fecha) FILTER (WHERE m.tipo = 'pago') AS "ultimoPago",
            (ARRAY_AGG(m.monto ORDER BY m.fecha DESC, m.id DESC) FILTER (WHERE m.tipo = 'pago'))[1] AS "montoUltimoPago",
            MAX(m.fecha) FILTER (WHERE m.tipo = 'compra') AS "ultimaCompra",
            MIN(m.fecha) AS desde
     FROM clientes c LEFT JOIN movimientos_cliente m ON m."clienteId" = c.id
     WHERE ${condiciones.join(' AND ')}
     GROUP BY c.id`,
    { replacements: reemplazos, type: QueryTypes.SELECT }
  );
  let lista = filas.map(fila);
  const totalDeuda = redondear(lista.reduce((s, c) => s + Math.max(0, c.saldo), 0));
  const deudores = lista.filter((c) => c.saldo > 0.009).length;
  if (deben === true || deben === '1' || deben === 'true') lista = lista.filter((c) => c.saldo > 0.009);

  const nombre = (a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' });
  // Antigüedad: desde el último pago (o desde que empezó a deber si nunca pagó).
  const referencia = (c) => new Date(c.ultimoPago ? c.ultimoPago.fecha : c.desde || Date.now()).getTime();
  if (orden === 'nombre') lista.sort(nombre);
  else if (orden === 'antiguedad') lista.sort((a, b) => (b.saldo > 0.009) - (a.saldo > 0.009) || referencia(a) - referencia(b) || nombre(a, b));
  else lista.sort((a, b) => b.saldo - a.saldo || nombre(a, b));

  return { totalDeuda, deudores, clientes: lista.slice(0, 1000) };
}

async function buscarCliente(comercioId, id, transaction) {
  const cliente = await Cliente.findOne({ where: conComercio(comercioId, { id }), transaction });
  if (!cliente) throw AppError.notFound('Cliente no encontrado');
  return cliente;
}

/** Ficha del cliente con todos sus movimientos y el saldo después de cada uno. */
async function ficha(comercioId, id) {
  const cliente = await buscarCliente(comercioId, id);
  const movs = await MovimientoCliente.findAll({
    where: conComercio(comercioId, { clienteId: cliente.id }),
    include: [{ model: Usuario, as: 'usuario', attributes: ['nombre'] }],
    order: [['fecha', 'ASC'], ['id', 'ASC']],
  });
  // Forma de pago y cuenta de cada pago.
  const dineroIds = movs.map((m) => m.movimientoDineroId).filter(Boolean);
  const dinero = new Map();
  if (dineroIds.length) {
    const filas = await MovimientoDinero.findAll({ where: conComercio(comercioId, { id: dineroIds }), attributes: ['id', 'medioPagoId', 'cuentaDestinoId'] });
    const medios = new Map((await MedioPago.findAll({ where: conComercio(comercioId), attributes: ['id', 'nombre'] })).map((m) => [m.id, m.nombre]));
    const cuentas = new Map((await CuentaDestino.findAll({ where: conComercio(comercioId), attributes: ['id', 'nombre'] })).map((c) => [c.id, c.nombre]));
    for (const f of filas) dinero.set(f.id, { medio: medios.get(f.medioPagoId) || null, cuenta: f.cuentaDestinoId ? cuentas.get(f.cuentaDestinoId) || null : null });
  }
  let saldo = 0;
  const movimientos = movs.map((m) => {
    saldo = redondear(saldo + Number(m.monto));
    return {
      id: m.id,
      fecha: m.fecha,
      tipo: m.tipo,
      concepto: m.concepto,
      monto: Number(m.monto),
      saldo,
      ventaId: m.ventaId,
      usuario: m.usuario ? m.usuario.nombre : null,
      ...(dinero.get(m.movimientoDineroId) || {}),
    };
  });
  const pagos = movimientos.filter((m) => m.tipo === 'pago');
  return {
    id: cliente.id,
    nombre: cliente.nombre,
    telefono: cliente.telefono,
    dni: cliente.dni,
    notas: cliente.notas,
    activo: cliente.activo,
    saldo,
    totalComprado: redondear(movimientos.filter((m) => m.tipo === 'compra').reduce((s, m) => s + m.monto, 0)),
    totalPagado: redondear(-pagos.reduce((s, m) => s + m.monto, 0)),
    ultimoPago: pagos.length ? { fecha: pagos[pagos.length - 1].fecha, monto: -pagos[pagos.length - 1].monto } : null,
    movimientos: movimientos.reverse(),
  };
}

async function guardar(comercioId, id, datos = {}) {
  const campos = {};
  if (!id || datos.nombre !== undefined) {
    campos.nombre = texto(datos.nombre, 100);
    if (!campos.nombre) throw AppError.badRequest('Poné el nombre del cliente');
  }
  if (datos.telefono !== undefined) campos.telefono = texto(datos.telefono, 40);
  if (datos.dni !== undefined) {
    const dni = soloDigitos(datos.dni);
    if (dni && (dni.length < 6 || dni.length > 11)) throw AppError.badRequest('Revisá el DNI');
    campos.dni = dni || null;
  }
  if (datos.notas !== undefined) campos.notas = texto(datos.notas, 300);
  if (datos.activo !== undefined) campos.activo = Boolean(datos.activo);

  if (campos.dni) {
    const otro = await Cliente.findOne({ where: conComercio(comercioId, { dni: campos.dni }) });
    if (otro && otro.id !== id) throw AppError.conflict(`Ese DNI ya es de ${otro.nombre}`, 'DNI_REPETIDO');
  }
  if (id) {
    const cliente = await buscarCliente(comercioId, id);
    await cliente.update(campos);
    return ficha(comercioId, cliente.id);
  }
  const cliente = await Cliente.create({ comercioId, ...campos });
  return ficha(comercioId, cliente.id);
}

/**
 * El cliente paga (todo o parte de) su deuda. La plata entra en la caja del
 * día con su forma de pago (y la cuenta, si fue transferencia).
 */
async function registrarPago(comercioId, usuarioId, clienteId, datos = {}) {
  const monto = montoValido(datos.monto);
  await sequelize.transaction(async (transaction) => {
    const cliente = await buscarCliente(comercioId, clienteId, transaction);
    const nota = texto(datos.nota, 100);
    const dinero = await caja.movimiento(
      comercioId,
      usuarioId,
      { tipo: 'ingreso', concepto: `Pago de cuenta corriente · ${cliente.nombre}`.slice(0, 160), monto, medioPagoId: datos.medioPagoId, cuentaDestinoId: datos.cuentaDestinoId },
      { transaction }
    );
    await MovimientoCliente.create(
      { comercioId, clienteId: cliente.id, tipo: 'pago', monto: -monto, concepto: nota ? `Pago · ${nota}` : 'Pago', fecha: new Date(), movimientoDineroId: dinero.id, usuarioId },
      { transaction }
    );
  });
  return ficha(comercioId, clienteId);
}

/**
 * Ajuste a mano (no toca la caja): para corregir un error o cargar la deuda
 * que el cliente traía de antes. monto > 0 sube la deuda, < 0 la baja.
 */
async function ajustar(comercioId, usuarioId, clienteId, datos = {}) {
  const monto = montoValido(datos.monto, { conSigno: true });
  const concepto = texto(datos.concepto, 160);
  if (!concepto) throw AppError.badRequest('Contá por qué es el ajuste');
  const cliente = await buscarCliente(comercioId, clienteId);
  await MovimientoCliente.create({ comercioId, clienteId: cliente.id, tipo: 'ajuste', monto, concepto, fecha: fechaValida(datos.fecha), usuarioId });
  return ficha(comercioId, clienteId);
}

module.exports = { listar, ficha, guardar, registrarPago, ajustar };
