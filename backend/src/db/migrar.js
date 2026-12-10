const { Umzug, SequelizeStorage } = require('umzug');
const { sequelize } = require('../config/database');

// Lista EXPLÍCITA de migraciones (sin escanear la carpeta): se ve qué se aplica y en qué orden.
const migraciones = [
  { name: '0001-esquema-inicial', ...require('./migraciones/0001-esquema-inicial') },
  { name: '0002-pagos-caja-compras-cierres', ...require('./migraciones/0002-pagos-caja-compras-cierres') },
  { name: '0003-clientes-cuentas-caja-automatica', ...require('./migraciones/0003-clientes-cuentas-caja-automatica') },
  { name: '0004-plazo-cuenta-corriente', ...require('./migraciones/0004-plazo-cuenta-corriente') },
  { name: '0005-prendas-a-mano', ...require('./migraciones/0005-prendas-a-mano') },
  { name: '0006-recargo-en-ventas', ...require('./migraciones/0006-recargo-en-ventas') },
  { name: '0007-pedidos-online', ...require('./migraciones/0007-pedidos-online') },
  { name: '0008-pedidos-venta-y-medios-por-color', ...require('./migraciones/0008-pedidos-venta-y-medios-por-color') },
  { name: '0009-talles-por-tipo', ...require('./migraciones/0009-talles-por-tipo') },
  { name: '0010-tarjetas-y-cuotas', ...require('./migraciones/0010-tarjetas-y-cuotas') },
  { name: '0011-genero-y-oportunidades', ...require('./migraciones/0011-genero-y-oportunidades') },
  { name: '0012-pago-online', ...require('./migraciones/0012-pago-online') },
  { name: '0013-dni-en-pedidos', ...require('./migraciones/0013-dni-en-pedidos') },
  { name: '0014-usuario-en-vez-de-email', ...require('./migraciones/0014-usuario-en-vez-de-email') },
];

const umzug = new Umzug({
  migrations: migraciones,
  context: sequelize.getQueryInterface(),
  storage: new SequelizeStorage({ sequelize, tableName: 'migraciones' }),
  logger: process.env.NODE_ENV === 'test' ? undefined : console,
});

/** Se llama al arrancar el servidor: aplica solo lo pendiente. */
async function ejecutarMigraciones() {
  const pendientes = await umzug.pending();
  if (pendientes.length === 0) return;
  console.log(`Aplicando ${pendientes.length} migración(es): ${pendientes.map((m) => m.name).join(', ')}`);
  await umzug.up();
}

module.exports = { umzug, ejecutarMigraciones };
