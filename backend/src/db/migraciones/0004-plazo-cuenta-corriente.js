const { DataTypes } = require('sequelize');

/** Plazo (en días) que tiene un cliente para pagar lo que compró a cuenta. */
async function up({ context: qi }) {
  await qi.addColumn('comercios', 'plazoCuentaDias', { type: DataTypes.INTEGER, allowNull: false, defaultValue: 30 });
}

async function down({ context: qi }) {
  await qi.removeColumn('comercios', 'plazoCuentaDias');
}

module.exports = { up, down };
