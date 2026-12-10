const { DataTypes } = require('sequelize');

/**
 * modelos.genero: para quién es la prenda ('mujer', 'hombre' o 'unisex'). Filtra el menú de la tienda.
 * modelos.precioOferta: precio de "Oportunidades". Vacío = sin descuento.
 */
async function up({ context: qi }) {
  await qi.addColumn('modelos', 'genero', { type: DataTypes.STRING(10), allowNull: false, defaultValue: 'mujer' });
  await qi.addColumn('modelos', 'precioOferta', { type: DataTypes.DECIMAL(12, 2), allowNull: true });
}
async function down({ context: qi }) {
  await qi.removeColumn('modelos', 'precioOferta');
  await qi.removeColumn('modelos', 'genero');
}
module.exports = { up, down };
