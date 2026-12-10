const { Op } = require('sequelize');
const {
  sequelize,
  Venta,
  VentaItem,
  VentaPago,
  MedioPago,
  CuentaDestino,
  Cliente,
  MovimientoCliente,
  MovimientoDinero,
  Variante,
  Modelo,
  ValorAtributo,
  Usuario,
} = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { precioVigente } = require('../utils/precios');
const { aplicarMovimiento } = require('./stock.service');
const caja = require('./caja.service');
const { aplicarPlan } = require('../utils/tarjetas');

const redondear = (n) => Math.round(n * 100) / 100;
const textoCorto = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) || null : null);

const cajaAbierta = caja.abierta;

/** Cuánto ya se devolvió de cada renglón vendido (sin contar ventas anuladas). */
async function devueltoPorItem(itemIds, transaction) {
  if (itemIds.length === 0) return new Map();
  const filas = await VentaItem.findAll({
    where: { ventaItemOrigenId: itemIds },
    include: [{ model: Venta, as: 'venta', attributes: [], where: { anuladaEn: null } }],
    attributes: ['ventaItemOrigenId', 'cantidad'],
    transaction,
  });
  const mapa = new Map();
  for (const f of filas) mapa.set(f.ventaItemOrigenId, (mapa.get(f.ventaItemOrigenId) || 0) - f.cantidad);
  return mapa;
}

/** Precio que se pagó realmente por unidad (con el descuento de esa venta repartido). */
function precioNeto(item, venta) {
  const subtotal = Number(venta.subtotal || 0);
  const factor = subtotal > 0 ? 1 - (Number(venta.descuento || 0) - Number(venta.recargo || 0)) / subtotal : 1;
  return redondear(Number(item.precioUnitario) * factor);
}

/**
 * Registra una venta en el local. Sirve también para cambios y devoluciones:
 *   items:  [{ varianteId, cantidad }]   cantidad > 0 se lleva · < 0 devuelve
 *           { ventaItemId } en una devolución = de qué venta vino (se devuelve
 *           al precio que se pagó, y no se puede devolver más de lo vendido).
 *   descuento: { tipo: 'porcentaje' | 'monto', valor } sobre lo que se lleva.
 *   recargo:   { tipo: 'porcentaje' | 'monto', valor } sobre lo que se lleva (se suma al total).
 *   pagos:  [{ medioPagoId, monto, cuentaDestinoId?, tarjeta?, cuotas? }] que sumen el total.
 *           Si el medio tiene tarjetas cargadas, `monto` va SIN el recargo de las cuotas: se suma acá.
 *           Total negativo = se le devuelve plata al cliente. Sin pagos se toma
 *           todo en efectivo. cuentaDestinoId = a qué cuenta llegó la transferencia.
 *   clienteId: obligatorio si algo va a la cuenta corriente (fiado).
 */
async function crear(comercioId, usuario, datos = {}) {
  const usuarioId = usuario.id;
  const entrada = Array.isArray(datos.items) ? datos.items : [];
  if (entrada.length === 0) throw AppError.badRequest('Agregá al menos un producto');
  if (entrada.length > 200) throw AppError.badRequest('Demasiados renglones');

  const llevar = new Map(); // varianteId -> cantidad
  const devolver = []; // { varianteId, cantidad (positiva), ventaItemId }
  for (const it of entrada) {
    const varianteId = Number(it.varianteId);
    const cantidad = Number(it.cantidad);
    if (!Number.isInteger(varianteId) || varianteId <= 0 || !Number.isInteger(cantidad) || cantidad === 0 || Math.abs(cantidad) > 1000) {
      throw AppError.badRequest('Revisá los productos y cantidades');
    }
    if (cantidad > 0) llevar.set(varianteId, (llevar.get(varianteId) || 0) + cantidad);
    else {
      const ventaItemId = it.ventaItemId == null ? null : Number(it.ventaItemId);
      if (ventaItemId !== null && (!Number.isInteger(ventaItemId) || ventaItemId <= 0)) throw AppError.badRequest('Renglón de venta inválido');
      devolver.push({ varianteId, cantidad: -cantidad, ventaItemId });
    }
  }

  return sequelize.transaction(async (transaction) => {
    // Se bloquean las variantes ANTES de anotar nada y siempre en el mismo
    // orden, así dos ventas simultáneas esperan su turno sin trabarse.
    const ids = [...new Set([...llevar.keys(), ...devolver.map((d) => d.varianteId)])].sort((a, b) => a - b);
    const variantes = await Variante.findAll({
      where: conComercio(comercioId, { id: ids }),
      order: [['id', 'ASC']],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (variantes.length !== ids.length) throw AppError.notFound('Algún producto no existe');
    const porId = new Map(variantes.map((v) => [v.id, v]));
    for (const id of llevar.keys()) if (!porId.get(id).activo) throw AppError.badRequest(`${porId.get(id).codigo} está dado de baja`);

    const modelos = new Map(
      (await Modelo.findAll({ where: conComercio(comercioId, { id: [...new Set(variantes.map((v) => v.modeloId))] }), attributes: ['id', 'nombre', 'precio', 'precioOferta'], transaction })).map((m) => [m.id, m])
    );
    const valores = new Map((await ValorAtributo.findAll({ where: conComercio(comercioId), attributes: ['id', 'nombre'], transaction })).map((v) => [v.id, v.nombre]));
    const describir = (v) => {
      const detalle = [valores.get(v.valor1Id), valores.get(v.valor2Id)].filter(Boolean).join(' ');
      return `${modelos.get(v.modeloId).nombre}${detalle ? ` ${detalle}` : ''}`.slice(0, 200);
    };

    // Lo que se lleva, al precio actual.
    const items = [...llevar].map(([varianteId, cantidad]) => {
      const v = porId.get(varianteId);
      const precioUnitario = precioVigente(modelos.get(v.modeloId));
      return { varianteId, codigo: v.codigo, descripcion: describir(v), cantidad, precioUnitario, subtotal: redondear(precioUnitario * cantidad), ventaItemOrigenId: null };
    });

    // Lo que se devuelve: al precio pagado si se indica la venta original.
    const origenIds = devolver.filter((d) => d.ventaItemId).map((d) => d.ventaItemId);
    const origenes = new Map();
    if (origenIds.length) {
      const filas = await VentaItem.findAll({
        where: { id: origenIds },
        include: [{ model: Venta, as: 'venta', where: conComercio(comercioId), required: true }],
        transaction,
      });
      for (const f of filas) origenes.set(f.id, f);
    }
    const yaDevuelto = await devueltoPorItem(origenIds, transaction);
    const pedidoPorOrigen = new Map();
    for (const d of devolver) {
      const v = porId.get(d.varianteId);
      let precioUnitario = precioVigente(modelos.get(v.modeloId));
      if (d.ventaItemId) {
        const origen = origenes.get(d.ventaItemId);
        if (!origen) throw AppError.notFound('No encontramos la venta original');
        if (origen.venta.anuladaEn) throw AppError.badRequest('Esa venta está anulada');
        if (origen.varianteId !== d.varianteId || origen.cantidad <= 0) throw AppError.badRequest('El producto no coincide con la venta original');
        const pedido = (pedidoPorOrigen.get(d.ventaItemId) || 0) + d.cantidad;
        pedidoPorOrigen.set(d.ventaItemId, pedido);
        const disponible = origen.cantidad - (yaDevuelto.get(d.ventaItemId) || 0);
        if (pedido > disponible) throw AppError.badRequest(`De ${origen.codigo} se pueden devolver ${disponible} como máximo`);
        precioUnitario = precioNeto(origen, origen.venta);
      }
      items.push({
        varianteId: d.varianteId,
        codigo: v.codigo,
        descripcion: describir(v),
        cantidad: -d.cantidad,
        precioUnitario,
        subtotal: redondear(-precioUnitario * d.cantidad),
        ventaItemOrigenId: d.ventaItemId,
      });
    }

    // Descuento: sólo sobre lo que se lleva.
    const subtotal = redondear(items.filter((i) => i.cantidad > 0).reduce((s, i) => s + i.subtotal, 0));
    const devuelto = redondear(items.filter((i) => i.cantidad < 0).reduce((s, i) => s + i.subtotal, 0));
    let descuento = 0;
    if (datos.descuento && Number(datos.descuento.valor)) {
      const valor = Number(datos.descuento.valor);
      if (!Number.isFinite(valor) || valor < 0) throw AppError.badRequest('Descuento inválido');
      if (datos.descuento.tipo === 'porcentaje') {
        if (valor > 100) throw AppError.badRequest('El descuento no puede pasar el 100%');
        descuento = redondear((subtotal * valor) / 100);
      } else if (datos.descuento.tipo === 'monto') {
        descuento = redondear(valor);
      } else throw AppError.badRequest('Tipo de descuento inválido');
      if (descuento > subtotal) throw AppError.badRequest('El descuento es mayor que lo que se lleva');
      const tope = usuario.rol && usuario.rol.topeDescuento != null ? Number(usuario.rol.topeDescuento) : null;
      if (!(usuario.rol && usuario.rol.esAdmin) && tope !== null && subtotal > 0 && (descuento / subtotal) * 100 > tope + 0.001) {
        throw AppError.forbidden(`Tu descuento máximo es ${tope}%`);
      }
    }
    // Recargo: igual que el descuento pero suma. Sin tope: lo decide quien cobra.
    let recargo = 0;
    if (datos.recargo && Number(datos.recargo.valor)) {
      const valor = Number(datos.recargo.valor);
      if (!Number.isFinite(valor) || valor < 0) throw AppError.badRequest('Recargo inválido');
      if (subtotal <= 0) throw AppError.badRequest('El recargo se aplica sobre lo que se lleva');
      if (datos.recargo.tipo === 'porcentaje') {
        if (valor > 100) throw AppError.badRequest('El recargo no puede pasar el 100%');
        recargo = redondear((subtotal * valor) / 100);
      } else if (datos.recargo.tipo === 'monto') {
        if (valor > 1e9) throw AppError.badRequest('Recargo inválido');
        recargo = redondear(valor);
      } else throw AppError.badRequest('Tipo de recargo inválido');
    }
    let total = redondear(subtotal - descuento + recargo + devuelto);

    // Pagos.
    const medios = await MedioPago.findAll({ where: conComercio(comercioId, { activo: true }), order: [['orden', 'ASC'], ['id', 'ASC']], transaction });
    const medioPorId = new Map(medios.map((m) => [m.id, m]));
    let pagos = Array.isArray(datos.pagos) ? datos.pagos : null;
    if (!pagos || pagos.length === 0) {
      if (total === 0) pagos = [];
      else {
        const efectivo = medios.find((m) => m.esEfectivo) || medios[0];
        if (!efectivo) throw AppError.badRequest('No hay formas de pago cargadas');
        pagos = [{ medioPagoId: efectivo.id, monto: total }];
      }
    }
    const pagosLimpios = [];
    for (const p of pagos) {
      const medioPagoId = Number(p.medioPagoId);
      const monto = redondear(Number(p.monto));
      if (!medioPorId.has(medioPagoId)) throw AppError.badRequest('Forma de pago inválida');
      if (!Number.isFinite(monto) || monto === 0) continue;
      if (Math.sign(monto) !== Math.sign(total)) throw AppError.badRequest('Revisá los montos de los pagos');
      // Al devolver plata no se exige la cuenta (puede salir de cualquiera).
      const cuentaDestinoId = await caja.validarCuenta(comercioId, medioPorId.get(medioPagoId), p.cuentaDestinoId, { obligatoria: monto > 0, transaction });
      pagosLimpios.push({ medioPagoId, monto, cuentaDestinoId, pedidoTarjeta: p.tarjeta, pedidoCuotas: p.cuotas });
    }
    const suma = redondear(pagosLimpios.reduce((s, p) => s + p.monto, 0));
    if (Math.abs(suma - total) > 0.009) throw AppError.badRequest(`Los pagos suman ${suma} y el total es ${total}`);

    // Recargo por tarjeta y cuotas: se suma al pago y al total de la venta.
    for (const p of pagosLimpios) {
      const plan = aplicarPlan(medioPorId.get(p.medioPagoId), p.monto, { tarjeta: p.pedidoTarjeta, cuotas: p.pedidoCuotas });
      delete p.pedidoTarjeta;
      delete p.pedidoCuotas;
      if (plan.tarjeta) Object.assign(p, { tarjeta: plan.tarjeta, cuotas: plan.cuotas });
      p.monto = redondear(p.monto + plan.recargo);
      recargo = redondear(recargo + plan.recargo);
      total = redondear(total + plan.recargo);
    }

    // Cliente: obligatorio si algo va a la cuenta corriente.
    const aCuenta = pagosLimpios.filter((p) => medioPorId.get(p.medioPagoId).esCuentaCorriente);
    let cliente = null;
    if (datos.clienteId !== undefined && datos.clienteId !== null && datos.clienteId !== '') {
      cliente = await Cliente.findOne({ where: conComercio(comercioId, { id: Number(datos.clienteId) || 0 }), transaction });
      if (!cliente) throw AppError.badRequest('Cliente no encontrado');
    }
    if (aCuenta.length && !cliente) throw AppError.badRequest('Elegí a qué cliente se le anota en la cuenta corriente', 'FALTA_CLIENTE');

    const cajaHoy = await caja.asegurar(comercioId, usuarioId, transaction);
    const venta = await Venta.create(
      { comercioId, usuarioId, canal: 'local', subtotal, descuento, recargo, total, nota: textoCorto(datos.nota, 200), cajaId: cajaHoy.id, clienteId: cliente ? cliente.id : null },
      { transaction }
    );
    await VentaItem.bulkCreate(items.map((i) => ({ ...i, ventaId: venta.id })), { transaction });
    if (pagosLimpios.length) await VentaPago.bulkCreate(pagosLimpios.map((p) => ({ ...p, ventaId: venta.id })), { transaction });
    for (const p of aCuenta) {
      await MovimientoCliente.create(
        {
          comercioId,
          clienteId: cliente.id,
          tipo: p.monto > 0 ? 'compra' : 'devolucion',
          monto: p.monto,
          concepto: `${p.monto > 0 ? 'Compra' : 'Devolución'} · venta #${venta.id}`,
          fecha: new Date(),
          ventaId: venta.id,
          usuarioId,
        },
        { transaction }
      );
    }

    // Devoluciones primero: si es un cambio por la misma prenda, el stock alcanza.
    for (const i of [...items].sort((a, b) => a.cantidad - b.cantidad)) {
      await aplicarMovimiento({
        comercioId,
        varianteId: i.varianteId,
        tipo: i.cantidad > 0 ? 'venta' : 'devolucion',
        cantidad: -i.cantidad,
        usuarioId,
        ventaId: venta.id,
        transaction,
      });
    }
    return {
      id: venta.id,
      fecha: venta.createdAt,
      subtotal,
      descuento,
      recargo,
      devuelto,
      total,
      enCaja: true,
      cliente: cliente ? { id: cliente.id, nombre: cliente.nombre } : null,
      items,
      pagos: pagosLimpios.map((p) => ({ ...p, medio: medioPorId.get(p.medioPagoId).nombre })),
    };
  });
}

/**
 * Anula una venta mal cargada: vuelve el stock como estaba y deja anotada la
 * salida (o entrada) de plata, para que la caja cierre bien.
 */
async function anular(comercioId, usuarioId, ventaId, motivo) {
  const razon = textoCorto(motivo, 200);
  if (!razon) throw AppError.badRequest('Contá brevemente por qué se anula');
  return sequelize.transaction(async (transaction) => {
    const venta = await Venta.findOne({ where: conComercio(comercioId, { id: ventaId }), lock: transaction.LOCK.UPDATE, transaction });
    if (!venta) throw AppError.notFound('Venta no encontrada');
    if (venta.anuladaEn) throw AppError.conflict('Esta venta ya estaba anulada', 'YA_ANULADA');
    const items = await VentaItem.findAll({ where: { ventaId: venta.id }, order: [['varianteId', 'ASC']], transaction });
    const devoluciones = await devueltoPorItem(items.map((i) => i.id), transaction);
    if ([...devoluciones.values()].some((c) => c > 0)) {
      throw AppError.conflict('Esta venta ya tiene devoluciones o cambios. Anulá primero esos.', 'TIENE_DEVOLUCIONES');
    }
    for (const i of items) {
      await aplicarMovimiento({ comercioId, varianteId: i.varianteId, tipo: 'anulacion', cantidad: i.cantidad, usuarioId, ventaId: venta.id, nota: razon, transaction });
    }
    const cajaHoy = await caja.asegurar(comercioId, usuarioId, transaction);
    const pagos = await VentaPago.findAll({ where: { ventaId: venta.id }, transaction });
    const medios = new Map((await MedioPago.findAll({ where: conComercio(comercioId), transaction })).map((m) => [m.id, m]));
    for (const p of pagos) {
      const monto = Number(p.monto);
      // Se anota también lo de cuenta corriente, así la caja muestra lo vendido neto.
      await MovimientoDinero.create(
        {
          comercioId,
          tipo: monto > 0 ? 'egreso' : 'ingreso',
          concepto: `Anulación de la venta #${venta.id}`,
          monto: Math.abs(monto),
          medioPagoId: p.medioPagoId,
          cuentaDestinoId: p.cuentaDestinoId,
          cajaId: cajaHoy.id,
          usuarioId,
          ventaId: venta.id,
        },
        { transaction }
      );
      const medio = medios.get(p.medioPagoId);
      if (medio && medio.esCuentaCorriente && venta.clienteId) {
        await MovimientoCliente.create(
          { comercioId, clienteId: venta.clienteId, tipo: 'anulacion', monto: -monto, concepto: `Anulación de la venta #${venta.id}`, fecha: new Date(), ventaId: venta.id, usuarioId },
          { transaction }
        );
      }
    }
    await venta.update({ estado: 'anulada', anuladaEn: new Date(), anuladaPorId: usuarioId, motivoAnulacion: razon }, { transaction });
    return { id: venta.id, anulada: true };
  });
}

async function nombresUsuarios(comercioId, ids) {
  const lista = [...new Set(ids.filter(Boolean))];
  if (!lista.length) return new Map();
  return new Map((await Usuario.findAll({ where: conComercio(comercioId, { id: lista }), attributes: ['id', 'nombre'] })).map((u) => [u.id, u.nombre]));
}

async function nombresMedios(comercioId) {
  return new Map((await MedioPago.findAll({ where: conComercio(comercioId), attributes: ['id', 'nombre'] })).map((m) => [m.id, m.nombre]));
}

async function nombresCuentas(comercioId) {
  return new Map((await CuentaDestino.findAll({ where: conComercio(comercioId), attributes: ['id', 'nombre'] })).map((c) => [c.id, c.nombre]));
}

async function nombresClientes(comercioId, ids) {
  const lista = [...new Set(ids.filter(Boolean))];
  if (!lista.length) return new Map();
  return new Map((await Cliente.findAll({ where: conComercio(comercioId, { id: lista }), attributes: ['id', 'nombre'] })).map((c) => [c.id, c.nombre]));
}

function resumenVenta(v, usuarios, medios, cuentas = new Map(), clientes = new Map()) {
  const items = v.items || [];
  return {
    id: v.id,
    fecha: v.createdAt,
    subtotal: Number(v.subtotal ?? v.total),
    descuento: Number(v.descuento || 0),
    recargo: Number(v.recargo || 0),
    total: Number(v.total),
    anulada: Boolean(v.anuladaEn),
    esCambio: items.some((i) => i.cantidad < 0),
    usuario: usuarios.get(v.usuarioId) || null,
    cliente: v.clienteId ? { id: v.clienteId, nombre: clientes.get(v.clienteId) || '—' } : null,
    unidades: items.reduce((s, i) => s + Math.max(0, i.cantidad), 0),
    items: items.map((i) => ({ codigo: i.codigo, descripcion: i.descripcion, cantidad: i.cantidad, subtotal: Number(i.subtotal) })),
    pagos: (v.pagos || []).map((p) => ({ medio: medios.get(p.medioPagoId) || '—', cuenta: p.cuentaDestinoId ? cuentas.get(p.cuentaDestinoId) || null : null, monto: Number(p.monto), ...(p.tarjeta && { tarjeta: p.tarjeta, cuotas: p.cuotas }) })),
  };
}

/** Últimas ventas (para la pantalla Vender). */
async function ultimas(comercioId, limite = 20) {
  const ventas = await Venta.findAll({
    where: conComercio(comercioId),
    include: [
      { model: VentaItem, as: 'items' },
      { model: VentaPago, as: 'pagos' },
    ],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: Math.min(Number(limite) || 20, 100),
  });
  const usuarios = await nombresUsuarios(comercioId, ventas.map((v) => v.usuarioId));
  const medios = await nombresMedios(comercioId);
  const cuentas = await nombresCuentas(comercioId);
  const clientes = await nombresClientes(comercioId, ventas.map((v) => v.clienteId));
  return ventas.map((v) => resumenVenta(v, usuarios, medios, cuentas, clientes));
}

/** Detalle completo de una venta, con lo que todavía se puede devolver. */
async function detalle(comercioId, ventaId) {
  const venta = await Venta.findOne({
    where: conComercio(comercioId, { id: ventaId }),
    include: [
      { model: VentaItem, as: 'items' },
      { model: VentaPago, as: 'pagos' },
    ],
    order: [[{ model: VentaItem, as: 'items' }, 'id', 'ASC']],
  });
  if (!venta) throw AppError.notFound('Venta no encontrada');
  const usuarios = await nombresUsuarios(comercioId, [venta.usuarioId, venta.anuladaPorId]);
  const medios = await nombresMedios(comercioId);
  const devuelto = await devueltoPorItem(venta.items.map((i) => i.id));
  const base = resumenVenta(venta, usuarios, medios, await nombresCuentas(comercioId), await nombresClientes(comercioId, [venta.clienteId]));
  // Devoluciones hechas después, en otras ventas.
  const posteriores = await VentaItem.findAll({
    where: { ventaItemOrigenId: { [Op.in]: venta.items.map((i) => i.id) } },
    include: [{ model: Venta, as: 'venta', attributes: ['id', 'createdAt', 'anuladaEn'] }],
  });
  return {
    ...base,
    nota: venta.nota,
    anuladaEn: venta.anuladaEn,
    anuladaPor: usuarios.get(venta.anuladaPorId) || null,
    motivoAnulacion: venta.motivoAnulacion,
    items: venta.items.map((i) => ({
      id: i.id,
      varianteId: i.varianteId,
      codigo: i.codigo,
      descripcion: i.descripcion,
      cantidad: i.cantidad,
      precioUnitario: Number(i.precioUnitario),
      precioPagado: i.cantidad > 0 ? precioNeto(i, venta) : Number(i.precioUnitario),
      subtotal: Number(i.subtotal),
      devuelto: devuelto.get(i.id) || 0,
      sePuedeDevolver: !venta.anuladaEn && i.cantidad > 0 ? i.cantidad - (devuelto.get(i.id) || 0) : 0,
    })),
    cambiosPosteriores: [...new Set(posteriores.filter((p) => !p.venta.anuladaEn).map((p) => p.venta.id))],
  };
}

module.exports = { crear, anular, ultimas, detalle, cajaAbierta };
