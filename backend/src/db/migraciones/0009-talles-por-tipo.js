const { DataTypes } = require('sequelize');

/** tipos_producto.tallesIds: los talles que un tipo trae marcados al cargar un producto nuevo. */
async function up({ context: qi }) {
  await qi.addColumn('tipos_producto', 'tallesIds', { type: DataTypes.JSONB, allowNull: false, defaultValue: [] });
}
async function down({ context: qi }) {
  await qi.removeColumn('tipos_producto', 'tallesIds');
}
module.exports = { up, down };
