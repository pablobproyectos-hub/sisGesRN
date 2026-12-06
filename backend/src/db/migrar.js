const { Umzug, SequelizeStorage } = require('umzug');
const { sequelize } = require('../config/database');

// Lista EXPLÍCITA de migraciones (sin escanear la carpeta): se ve qué se aplica y en qué orden.
const migraciones = [
  { name: '0001-esquema-inicial', ...require('./migraciones/0001-esquema-inicial') },
  { name: '0002-pagos-caja-compras-cierres', ...require('./migraciones/0002-pagos-caja-compras-cierres') },
  { name: '0003-clientes-cuentas-caja-automatica', ...require('./migraciones/0003-clientes-cuentas-caja-automatica') },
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
