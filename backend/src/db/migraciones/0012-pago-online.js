const { DataTypes } = require('sequelize');

/**
 * Pago de la tienda online: qué cuentas se muestran a los clientes y qué alias le tocó a cada pedido
 * (queda guardado para que no cambie y para saber en el panel a qué cuenta tiene que llegar).
 */
async function up({ context: qi }) {
  await qi.addColumn('cuentas_destino', 'enTienda', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true });
  await qi.addColumn('pedidos', 'aliasPago', { type: DataTypes.STRING(120), allowNull: true });
  await qi.addColumn('pedidos', 'cuentaDestinoId', { type: DataTypes.INTEGER, allowNull: true });
}
async function down({ context: qi }) {
  await qi.removeColumn('pedidos', 'cuentaDestinoId');
  await qi.removeColumn('pedidos', 'aliasPago');
  await qi.removeColumn('cuentas_destino', 'enTienda');
}
module.exports = { up, down };
