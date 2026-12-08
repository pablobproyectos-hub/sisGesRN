const { DataTypes } = require('sequelize');

/**
 * - pedidos.ventaId: la venta que se registra cuando el pedido online se cobra (entra en caja y estadísticas).
 * - pedidos.medioPagoId: con qué forma de pago se cobró.
 * - fotos.colorId: foto (o video) de un color puntual; null = vale para todos los colores.
 * - fotos.tipo: 'foto' | 'video'.
 */
async function up({ context: qi }) {
  await qi.addColumn('pedidos', 'ventaId', { type: DataTypes.INTEGER, allowNull: true, references: { model: 'ventas', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' });
  await qi.addColumn('fotos', 'colorId', { type: DataTypes.INTEGER, allowNull: true, references: { model: 'valores_atributo', key: 'id' }, onDelete: 'SET NULL', onUpdate: 'CASCADE' });
  await qi.addColumn('fotos', 'tipo', { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'foto' });
}

async function down({ context: qi }) {
  await qi.removeColumn('fotos', 'tipo');
  await qi.removeColumn('fotos', 'colorId');
  await qi.removeColumn('pedidos', 'ventaId');
}

module.exports = { up, down };
