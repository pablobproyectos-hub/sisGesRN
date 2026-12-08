const { sequelize, Variante, MovimientoStock, Usuario, Modelo } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');

/**
 * El stock se maneja como historial de movimientos. Cada movimiento guarda
 * la cantidad (+ entra, − sale), el saldo que quedó y quién lo hizo.
 * variantes.stock es una copia del saldo, actualizada en la MISMA
 * transacción y con la fila bloqueada, para que dos ventas al mismo tiempo
 * no se pisen.
 */
// carga: mercadería sin compra registrada · compra: con proveedor y costo ·
// anulacion: vuelve atrás una venta anulada.
// reserva / liberacion: pedidos de la tienda online (se aparta y, si no se paga, se devuelve).
const TIPOS = ['carga', 'compra', 'venta', 'devolucion', 'ajuste', 'anulacion', 'reserva', 'liberacion'];

async function aplicarMovimiento({ comercioId, varianteId, tipo, cantidad, usuarioId, ventaId = null, compraId = null, pedidoId = null, nota = null, transaction }) {
  if (!transaction) throw new Error('aplicarMovimiento necesita una transacción');
  if (!TIPOS.includes(tipo)) throw AppError.badRequest('Tipo de movimiento inválido');
  if (!Number.isInteger(cantidad) || cantidad === 0) throw AppError.badRequest('Cantidad inválida');

  const variante = await Variante.findOne({
    where: conComercio(comercioId, { id: varianteId }),
    transaction,
    lock: transaction.LOCK.UPDATE,
  });
  if (!variante) throw AppError.notFound('Producto no encontrado');

  const nuevo = variante.stock + cantidad;
  if (nuevo < 0) {
    throw AppError.conflict(
      `No hay stock suficiente de ${variante.codigo} (quedan ${variante.stock})`,
      'STOCK_INSUFICIENTE'
    );
  }
  await variante.update({ stock: nuevo }, { transaction });
  await MovimientoStock.create(
    { comercioId, varianteId, tipo, cantidad, stockResultante: nuevo, usuarioId, ventaId, compraId, pedidoId, nota },
    { transaction }
  );
  return variante;
}

/**
 * Movimiento cargado a mano desde la ficha:
 *  - carga / devolucion: { cantidad } positiva que se suma.
 *  - ajuste: { stockNuevo } = lo que hay realmente (se calcula la diferencia).
 */
async function movimientoManual(comercioId, usuarioId, datos) {
  const varianteId = Number(datos.varianteId);
  const nota = typeof datos.nota === 'string' ? datos.nota.trim().slice(0, 200) || null : null;
  return sequelize.transaction(async (transaction) => {
    if (datos.tipo === 'ajuste') {
      const stockNuevo = Number(datos.stockNuevo);
      if (!Number.isInteger(stockNuevo) || stockNuevo < 0) throw AppError.badRequest('El stock tiene que ser un número entero, 0 o más');
      const variante = await Variante.findOne({ where: conComercio(comercioId, { id: varianteId }), transaction, lock: transaction.LOCK.UPDATE });
      if (!variante) throw AppError.notFound('Producto no encontrado');
      const diferencia = stockNuevo - variante.stock;
      if (diferencia === 0) return variante;
      return aplicarMovimiento({ comercioId, varianteId, tipo: 'ajuste', cantidad: diferencia, usuarioId, nota, transaction });
    }
    if (datos.tipo !== 'carga' && datos.tipo !== 'devolucion') throw AppError.badRequest('Tipo de movimiento inválido');
    const cantidad = Number(datos.cantidad);
    if (!Number.isInteger(cantidad) || cantidad <= 0) throw AppError.badRequest('La cantidad tiene que ser un número entero mayor a 0');
    return aplicarMovimiento({ comercioId, varianteId, tipo: datos.tipo, cantidad, usuarioId, nota, transaction });
  });
}

/** Últimos movimientos de las variantes de un modelo. */
async function historialModelo(comercioId, modeloId) {
  const modelo = await Modelo.findOne({ where: conComercio(comercioId, { id: modeloId }), attributes: ['id'] });
  if (!modelo) throw AppError.notFound('Producto no encontrado');
  const movimientos = await MovimientoStock.findAll({
    where: conComercio(comercioId),
    include: [
      { model: Variante, as: 'variante', where: { modeloId }, attributes: ['codigo'] },
      { model: Usuario, as: 'usuario', attributes: ['nombre'] },
    ],
    order: [['createdAt', 'DESC'], ['id', 'DESC']],
    limit: 100,
  });
  return movimientos.map((m) => ({
    id: m.id,
    fecha: m.createdAt,
    tipo: m.tipo,
    cantidad: m.cantidad,
    stockResultante: m.stockResultante,
    codigo: m.variante.codigo,
    usuario: m.usuario ? m.usuario.nombre : null,
    ventaId: m.ventaId,
    nota: m.nota,
  }));
}

module.exports = { TIPOS, aplicarMovimiento, movimientoManual, historialModelo };
