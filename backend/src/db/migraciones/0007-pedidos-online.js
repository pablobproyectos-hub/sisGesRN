const { DataTypes } = require('sequelize');

/**
 * Pedidos de la tienda online. El stock se RESERVA al hacer el pedido (movimiento
 * 'reserva') y se libera si se cancela o vence sin pagar. El pago queda listo para
 * conectar con un proveedor (Mercado Pago): ver services/pagos.service.js.
 */
const fechas = () => ({
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
});

async function up({ context: qi }) {
  await qi.createTable('pedidos', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    comercioId: { type: DataTypes.UUID, allowNull: false, references: { model: 'comercios', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
    numero: { type: DataTypes.INTEGER, allowNull: false },
    // Código largo e imposible de adivinar: es el "link" del ticket del cliente.
    token: { type: DataTypes.STRING(40), allowNull: false, unique: true },
    // 'pendiente' (esperando pago) | 'pagado' | 'entregado' | 'cancelado' | 'vencido'
    estado: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'pendiente' },
    clienteNombre: { type: DataTypes.STRING(100), allowNull: false },
    clienteTelefono: { type: DataTypes.STRING(40), allowNull: false },
    clienteEmail: { type: DataTypes.STRING(120), allowNull: true },
    nota: { type: DataTypes.STRING(300), allowNull: true },
    subtotal: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    recargo: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    total: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    // Datos del cobro: proveedor ('manual' | 'mercadopago'), id externo y link de pago.
    medioPago: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'manual' },
    pagoReferencia: { type: DataTypes.STRING(120), allowNull: true },
    pagoUrl: { type: DataTypes.STRING(500), allowNull: true },
    pagadoEn: { type: DataTypes.DATE, allowNull: true },
    venceEn: { type: DataTypes.DATE, allowNull: false },
    ...fechas(),
  });
  await qi.addIndex('pedidos', ['comercioId', 'numero'], { unique: true });
  await qi.addIndex('pedidos', ['comercioId', 'estado']);

  await qi.createTable('pedido_items', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    pedidoId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'pedidos', key: 'id' }, onDelete: 'CASCADE', onUpdate: 'CASCADE' },
    varianteId: { type: DataTypes.INTEGER, allowNull: false, references: { model: 'variantes', key: 'id' }, onDelete: 'RESTRICT', onUpdate: 'CASCADE' },
    codigo: { type: DataTypes.STRING, allowNull: false },
    descripcion: { type: DataTypes.STRING(200), allowNull: false },
    talle: { type: DataTypes.STRING(40), allowNull: true },
    color: { type: DataTypes.STRING(40), allowNull: true },
    foto: { type: DataTypes.STRING(300), allowNull: true },
    cantidad: { type: DataTypes.INTEGER, allowNull: false },
    precioUnitario: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    subtotal: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    ...fechas(),
  });
  await qi.addColumn('movimientos_stock', 'pedidoId', { type: DataTypes.INTEGER, allowNull: true, references: { model: 'pedidos', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' });
}

async function down({ context: qi }) {
  await qi.removeColumn('movimientos_stock', 'pedidoId');
  await qi.dropTable('pedido_items');
  await qi.dropTable('pedidos');
}

module.exports = { up, down };
