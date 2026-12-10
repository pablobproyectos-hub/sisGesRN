const { DataTypes } = require('sequelize');

/**
 * medios_pago.planes: tarjetas y cuotas que ofrece ese medio, con su recargo: [{ tarjeta, cuotas, recargo (%) }].
 * venta_pagos.tarjeta / cuotas: con qué se pagó. El recargo en pesos ya queda sumado en el monto y en ventas.recargo.
 */
async function up({ context: qi }) {
  await qi.addColumn('medios_pago', 'planes', { type: DataTypes.JSONB, allowNull: false, defaultValue: [] });
  await qi.addColumn('venta_pagos', 'tarjeta', { type: DataTypes.STRING(40), allowNull: true });
  await qi.addColumn('venta_pagos', 'cuotas', { type: DataTypes.INTEGER, allowNull: true });
}
async function down({ context: qi }) {
  await qi.removeColumn('venta_pagos', 'cuotas');
  await qi.removeColumn('venta_pagos', 'tarjeta');
  await qi.removeColumn('medios_pago', 'planes');
}
module.exports = { up, down };
