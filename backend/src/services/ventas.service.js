const { sequelize, Venta, VentaItem, Variante, Modelo, ValorAtributo, Usuario } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { aplicarMovimiento } = require('./stock.service');

/**
 * Venta simple en el local: lista de { varianteId, cantidad }. Usa el
 * precio actual del producto, descuenta el stock (movimiento "venta") y
 * guarda una copia de descripción y precio en cada ítem, para que la venta
 * no cambie si después se edita el producto.
 *
 * Fuera de esta etapa: descuentos, forma de pago y caja.
 */
async function crear(comercioId, usuarioId, datos) {
  const entrada = Array.isArray(datos && datos.items) ? datos.items : [];
  // Une renglones repetidos de la misma variante.
  const cantidades = new Map();
  for (const it of entrada) {
    const id = Number(it.varianteId);
    const cantidad = Number(it.cantidad);
    if (!Number.isInteger(id) || id <= 0 || !Number.isInteger(cantidad) || cantidad <= 0 || cantidad > 1000) {
      throw AppError.badRequest('Revisá los productos y cantidades');
    }
    cantidades.set(id, (cantidades.get(id) || 0) + cantidad);
  }
  if (cantidades.size === 0) throw AppError.badRequest('Agregá al menos un producto');

  return sequelize.transaction(async (transaction) => {
    // Se bloquean las variantes ANTES de anotar nada, siempre en el mismo
    // orden: así dos ventas simultáneas del mismo producto esperan su turno
    // en vez de trabarse entre sí.
    const variantes = await Variante.findAll({
      where: conComercio(comercioId, { id: [...cantidades.keys()], activo: true }),
      order: [['id', 'ASC']],
      lock: transaction.LOCK.UPDATE,
      transaction,
    });
    if (variantes.length !== cantidades.size) throw AppError.notFound('Algún producto no existe');
    const modelos = new Map(
      (await Modelo.findAll({ where: conComercio(comercioId, { id: variantes.map((v) => v.modeloId) }), attributes: ['id', 'nombre', 'precio'], transaction })).map((m) => [m.id, m])
    );
    for (const v of variantes) v.modelo = modelos.get(v.modeloId);
    const valores = new Map(
      (await ValorAtributo.findAll({ where: conComercio(comercioId), transaction })).map((v) => [v.id, v.nombre])
    );

    const items = variantes.map((v) => {
      const cantidad = cantidades.get(v.id);
      const precioUnitario = Number(v.modelo.precio);
      const detalle = [valores.get(v.valor1Id), valores.get(v.valor2Id)].filter(Boolean).join(' ');
      return {
        varianteId: v.id,
        codigo: v.codigo,
        descripcion: `${v.modelo.nombre}${detalle ? ` ${detalle}` : ''}`.slice(0, 200),
        cantidad,
        precioUnitario,
        subtotal: Math.round(precioUnitario * cantidad * 100) / 100,
      };
    });
    const total = Math.round(items.reduce((s, i) => s + i.subtotal, 0) * 100) / 100;

    const venta = await Venta.create({ comercioId, usuarioId, canal: 'local', total }, { transaction });
    await VentaItem.bulkCreate(items.map((i) => ({ ...i, ventaId: venta.id })), { transaction });
    for (const i of items) {
      await aplicarMovimiento({
        comercioId,
        varianteId: i.varianteId,
        tipo: 'venta',
        cantidad: -i.cantidad,
        usuarioId,
        ventaId: venta.id,
        transaction,
      });
    }
    return { id: venta.id, fecha: venta.createdAt, total, items };
  });
}

/** Últimas ventas (para ver en la pantalla Vender). */
async function ultimas(comercioId, limite = 20) {
  const ventas = await Venta.findAll({
    where: conComercio(comercioId),
    include: [{ model: VentaItem, as: 'items' }],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: Math.min(Number(limite) || 20, 100),
  });
  const usuarios = new Map(
    (await Usuario.findAll({ where: conComercio(comercioId), attributes: ['id', 'nombre'] })).map((u) => [u.id, u.nombre])
  );
  return ventas.map((v) => ({
    id: v.id,
    fecha: v.createdAt,
    total: Number(v.total),
    usuario: usuarios.get(v.usuarioId) || null,
    items: v.items.map((i) => ({ codigo: i.codigo, descripcion: i.descripcion, cantidad: i.cantidad, subtotal: Number(i.subtotal) })),
  }));
}

module.exports = { crear, ultimas };
