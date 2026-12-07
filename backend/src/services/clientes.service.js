const { QueryTypes } = require('sequelize');
const { sequelize, Cliente, MovimientoCliente, MovimientoDinero, MedioPago, CuentaDestino, Usuario, Comercio, Venta, VentaItem, VentaPago, Variante, Modelo, TipoProducto, ValorAtributo } = require('../models');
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

/**
 * Desde cuándo debe y cuándo vence. Lo que paga se descuenta de la deuda más
 * vieja primero; la primera que queda sin cubrir marca el plazo.
 */
function vencimiento(movs, saldo, plazoDias) {
  const base = { plazoDias, deudaDesde: null, venceEl: null, vencida: false };
  if (saldo <= 0.009) return base;
  let credito = movs.filter((m) => Number(m.monto) < 0).reduce((s, m) => s - Number(m.monto), 0);
  for (const m of movs) {
    const monto = Number(m.monto);
    if (monto <= 0) continue;
    const resto = redondear(monto - credito);
    credito = Math.max(0, credito - monto);
    if (resto > 0.009) {
      const vence = new Date(new Date(m.fecha).getTime() + plazoDias * 86400000);
      return { plazoDias, deudaDesde: m.fecha, venceEl: vence, vencida: vence.getTime() < Date.now() };
    }
  }
  return base;
}

/** Ficha del cliente con todos sus movimientos y el saldo después de cada uno. */
async function ficha(comercioId, id) {
  const cliente = await buscarCliente(comercioId, id);
  const comercio = await Comercio.findByPk(comercioId, { attributes: ['plazoCuentaDias'] });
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
    ...vencimiento(movs, saldo, comercio.plazoCuentaDias || 30),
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

/**
 * Estado de cuenta (como el Excel de la dueña): una fila por prenda con fecha,
 * descripción, color, forma de pago, importe, pago en el momento y saldo corrido.
 * Los pagos posteriores y los ajustes van como filas propias.
 */
async function estadoCuenta(comercioId, id) {
  const cliente = await buscarCliente(comercioId, id);
  const comercio = await Comercio.findByPk(comercioId);
  const movs = await MovimientoCliente.findAll({ where: conComercio(comercioId, { clienteId: cliente.id }), order: [['fecha', 'ASC'], ['id', 'ASC']] });

  const medios = new Map((await MedioPago.findAll({ where: conComercio(comercioId), attributes: ['id', 'nombre', 'esCuentaCorriente'] })).map((m) => [m.id, m]));
  const valores = new Map((await ValorAtributo.findAll({ where: conComercio(comercioId) })).map((v) => [v.id, v]));
  // Cuál de los dos atributos de variante es el color (por su nombre o porque tiene colorHex).
  const esColor = (v) => {
    if (!v) return false;
    const nombreAtributo = comercio[`atributo${v.atributo}Nombre`] || '';
    return /colou?r/i.test(nombreAtributo) || (!/colou?r/i.test(comercio.atributo1Nombre || '') && !/colou?r/i.test(comercio.atributo2Nombre || '') && Boolean(v.colorHex));
  };

  const ventaIds = [...new Set(movs.map((m) => m.ventaId).filter(Boolean))];
  const ventas = new Map();
  const variantes = new Map();
  if (ventaIds.length) {
    const filas = await Venta.findAll({
      where: conComercio(comercioId, { id: ventaIds }),
      include: [{ model: VentaItem, as: 'items' }, { model: VentaPago, as: 'pagos' }],
    });
    for (const v of filas) ventas.set(v.id, v);
    const varianteIds = [...new Set(filas.flatMap((v) => v.items.map((i) => i.varianteId)).filter(Boolean))];
    if (varianteIds.length) {
      const vs = await Variante.findAll({
        where: conComercio(comercioId, { id: varianteIds }),
        include: [{ model: Modelo, as: 'modelo', include: [{ model: TipoProducto, as: 'tipo' }] }],
      });
      for (const v of vs) variantes.set(v.id, v);
    }
  }

  const filas = [];
  let saldo = 0;
  const agregar = (f) => {
    const importe = redondear(f.importe || 0);
    const pago = redondear(f.pago || 0);
    saldo = redondear(saldo + importe - pago);
    filas.push({ fecha: f.fecha, prenda: f.prenda, descripcion: f.descripcion || '', color: f.color || '', formaPago: f.formaPago || '', importe, pago, saldo, tipo: f.tipo, ventaId: f.ventaId || null });
  };
  const emitidas = new Set();

  for (const m of movs) {
    const monto = Number(m.monto);
    const venta = m.ventaId ? ventas.get(m.ventaId) : null;
    if (venta && (m.tipo === 'compra' || m.tipo === 'devolucion') && !emitidas.has(venta.id)) {
      emitidas.add(venta.id);
      const aCuenta = venta.pagos.filter((p) => medios.get(p.medioPagoId)?.esCuentaCorriente).reduce((s, p) => s + Number(p.monto), 0);
      const alMomento = redondear(Number(venta.total) - aCuenta);
      const formas = [...new Set(venta.pagos.filter((p) => !medios.get(p.medioPagoId)?.esCuentaCorriente).map((p) => medios.get(p.medioPagoId)?.nombre).filter(Boolean))];
      const formaPago = formas.length ? `${formas.join(' + ')} + Cuenta corriente` : 'Cuenta corriente';
      const lineas = venta.items.map((i) => {
        const v = i.varianteId ? variantes.get(i.varianteId) : null;
        if (!v) return { prenda: i.descripcion, descripcion: '', color: '', importe: Number(i.subtotal), cantidad: i.cantidad };
        const vals = [valores.get(v.valor1Id), valores.get(v.valor2Id)].filter(Boolean);
        const color = vals.filter(esColor).map((x) => x.nombre).join(' ');
        const otros = vals.filter((x) => !esColor(x)).map((x) => x.nombre);
        const prenda = (v.modelo.tipo && v.modelo.tipo.nombre) || v.modelo.nombre;
        return { prenda, descripcion: [v.modelo.nombre !== prenda ? v.modelo.nombre : '', ...otros].filter(Boolean).join(' '), color, importe: Number(i.subtotal), cantidad: i.cantidad };
      });
      if (Number(venta.descuento) > 0) lineas.push({ prenda: 'Descuento', descripcion: '', color: '', importe: -Number(venta.descuento), cantidad: 1 });
      if (Number(venta.recargo) > 0) lineas.push({ prenda: 'Recargo', descripcion: '', color: '', importe: Number(venta.recargo), cantidad: 1 });
      lineas.forEach((l, n) => {
        const ultima = n === lineas.length - 1;
        agregar({
          fecha: venta.createdAt,
          prenda: l.prenda,
          descripcion: `${l.descripcion}${Math.abs(l.cantidad) > 1 ? ` (x${Math.abs(l.cantidad)})` : ''}`.trim(),
          color: l.color,
          formaPago,
          importe: l.importe,
          // Lo que pagó en el momento va en la última prenda de la compra.
          pago: ultima ? alMomento : 0,
          tipo: m.tipo,
          ventaId: venta.id,
        });
      });
      continue;
    }
    if (m.tipo === 'compra' && m.prenda) {
      agregar({
        fecha: m.fecha,
        prenda: m.prenda,
        descripcion: m.descripcion,
        color: m.color,
        formaPago: Number(m.pagoMomento) > 0 ? `${m.formaPago} + Cuenta corriente` : 'Cuenta corriente',
        importe: Number(m.importe),
        pago: Number(m.pagoMomento),
        tipo: 'compra',
      });
      continue;
    }
    if (m.tipo === 'pago') agregar({ fecha: m.fecha, prenda: 'Pago', descripcion: (m.concepto || '').replace(/^Pago( · )?/, ''), formaPago: '', pago: -monto, tipo: 'pago' });
    else
      agregar({
        fecha: m.fecha,
        prenda: m.tipo === 'ajuste' ? 'Ajuste' : m.tipo === 'anulacion' ? 'Venta anulada' : m.tipo === 'devolucion' ? 'Devolución' : 'Compra',
        descripcion: m.concepto || '',
        importe: monto > 0 ? monto : 0,
        pago: monto < 0 ? -monto : 0,
        tipo: m.tipo,
        ventaId: m.ventaId,
      });
  }

  const plazoDias = comercio.plazoCuentaDias || 30;
  return {
    comercio: { nombre: comercio.nombre, direccion: comercio.direccion, telefono: comercio.whatsapp },
    cliente: { id: cliente.id, nombre: cliente.nombre, telefono: cliente.telefono, dni: cliente.dni },
    emitido: new Date(),
    filas,
    totalImporte: redondear(filas.reduce((s, f) => s + f.importe, 0)),
    totalPagado: redondear(filas.reduce((s, f) => s + f.pago, 0)),
    saldo,
    ...vencimiento(movs, saldo, plazoDias),
  };
}

/**
 * Prenda cargada a mano (sin venta): fecha, prenda, descripción, color, importe y
 * lo que pagó en el momento. La deuda sube por la diferencia. Si es de hoy, lo
 * que pagó entra en la caja; si es de una fecha anterior (datos viejos) no la toca.
 */
async function cargarPrenda(comercioId, usuarioId, clienteId, datos = {}) {
  const prenda = texto(datos.prenda, 80);
  if (!prenda) throw AppError.badRequest('Poné qué prenda es');
  const importe = montoValido(datos.importe);
  const pago = datos.pago === undefined || datos.pago === null || datos.pago === '' ? 0 : redondear(Number(datos.pago));
  if (!Number.isFinite(pago) || pago < 0 || pago > importe) throw AppError.badRequest('El pago no puede ser mayor que el importe');
  const fecha = fechaValida(datos.fecha);

  await sequelize.transaction(async (transaction) => {
    const cliente = await buscarCliente(comercioId, clienteId, transaction);
    const comercio = await Comercio.findByPk(comercioId, { attributes: ['zonaHoraria'], transaction });
    const dia = (f) => f.toLocaleDateString('en-CA', { timeZone: comercio.zonaHoraria || 'America/Argentina/Buenos_Aires' });
    const esHoy = dia(fecha) === dia(new Date());

    let formaPago = texto(datos.formaPago, 60);
    let movimientoDineroId = null;
    if (pago > 0) {
      const medio = datos.medioPagoId ? await MedioPago.findOne({ where: conComercio(comercioId, { id: Number(datos.medioPagoId) || 0, activo: true }), transaction }) : null;
      if (datos.medioPagoId && (!medio || medio.esCuentaCorriente)) throw AppError.badRequest('Forma de pago inválida');
      if (!medio && !formaPago) throw AppError.badRequest('Elegí con qué pagó');
      if (medio) formaPago = medio.nombre;
      if (esHoy) {
        if (!medio) throw AppError.badRequest('Elegí con qué pagó');
        const dinero = await caja.movimiento(
          comercioId,
          usuarioId,
          { tipo: 'ingreso', concepto: `${prenda} · ${cliente.nombre}`.slice(0, 160), monto: pago, medioPagoId: medio.id, cuentaDestinoId: datos.cuentaDestinoId },
          { transaction }
        );
        movimientoDineroId = dinero.id;
      }
    }
    await MovimientoCliente.create(
      {
        comercioId,
        clienteId: cliente.id,
        tipo: 'compra',
        monto: redondear(importe - pago),
        concepto: prenda,
        fecha: esHoy ? new Date() : fecha,
        prenda,
        descripcion: texto(datos.descripcion, 160),
        color: texto(datos.color, 40),
        formaPago: formaPago || 'Cuenta corriente',
        importe,
        pagoMomento: pago,
        movimientoDineroId,
        usuarioId,
      },
      { transaction }
    );
  });
  return ficha(comercioId, clienteId);
}

module.exports = { listar, ficha, guardar, registrarPago, ajustar, estadoCuenta, cargarPrenda };
