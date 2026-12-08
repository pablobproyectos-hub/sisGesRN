/**
 * Cobro de los pedidos online. HOY el pago es manual (el cliente retira y paga, o
 * transfiere y el local marca "pagado" desde el panel). Todo lo demás del flujo
 * (reserva de stock, vencimiento, estados, ticket) ya funciona.
 *
 * PARA CONECTAR MERCADO PAGO solo hay que completar dos funciones de este archivo:
 *   - iniciarPago(): crear la preferencia de Checkout Pro y devolver { medioPago:'mercadopago',
 *     pagoReferencia: <id de preferencia>, pagoUrl: <init_point> }.
 *   - procesarNotificacion(): validar la firma del webhook, consultar el pago y devolver
 *     { pedidoToken | pedidoId, aprobado: true|false, referencia }.
 * El resto (marcar pagado, liberar stock al rechazarse) lo hace pedidos.service.
 */
const AppError = require('../utils/AppError');

const PROVEEDOR = process.env.PAGOS_PROVEEDOR || 'manual'; // 'manual' | 'mercadopago'

async function iniciarPago(/* comercio, pedido */) {
  if (PROVEEDOR === 'mercadopago') throw AppError.badRequest('Mercado Pago todavía no está conectado');
  return { medioPago: 'manual', pagoReferencia: null, pagoUrl: null };
}

async function procesarNotificacion(/* req */) {
  throw AppError.badRequest('Mercado Pago todavía no está conectado');
}

module.exports = { PROVEEDOR, iniciarPago, procesarNotificacion };
