const { DataTypes } = require('sequelize');

/** Recargo de una venta (por ejemplo por pagar con tarjeta): se suma al total, como el descuento se resta. */
async function up({ context: qi }) {
  await qi.addColumn('ventas', 'recargo', { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 });
}

async function down({ context: qi }) {
  await qi.removeColumn('ventas', 'recargo');
}

module.exports = { up, down };
