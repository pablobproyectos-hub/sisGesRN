const { DataTypes } = require('sequelize');

/** pedidos.clienteDni: para identificar a quien retira (los pedidos anteriores quedan sin él). */
async function up({ context: qi }) {
  await qi.addColumn('pedidos', 'clienteDni', { type: DataTypes.STRING(11), allowNull: true });
}
async function down({ context: qi }) {
  await qi.removeColumn('pedidos', 'clienteDni');
}
module.exports = { up, down };
