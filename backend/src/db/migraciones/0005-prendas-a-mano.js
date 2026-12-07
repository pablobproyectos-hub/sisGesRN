const { DataTypes } = require('sequelize');

/**
 * Prendas cargadas a mano en la cuenta del cliente (sin pasar por una venta):
 * guardan qué es la prenda, su importe y lo que se pagó en el momento.
 */
const COLUMNAS = {
  prenda: { type: DataTypes.STRING(80), allowNull: true },
  descripcion: { type: DataTypes.STRING(160), allowNull: true },
  color: { type: DataTypes.STRING(40), allowNull: true },
  formaPago: { type: DataTypes.STRING(60), allowNull: true },
  importe: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
  pagoMomento: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
};

async function up({ context: qi }) {
  for (const [nombre, def] of Object.entries(COLUMNAS)) await qi.addColumn('movimientos_cliente', nombre, def);
}

async function down({ context: qi }) {
  for (const nombre of Object.keys(COLUMNAS)) await qi.removeColumn('movimientos_cliente', nombre);
}

module.exports = { up, down };
