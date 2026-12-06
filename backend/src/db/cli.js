// npm run migrar / npm run migracion:estado
const { umzug } = require('./migrar');
const { sequelize } = require('../config/database');

(async () => {
  const comando = process.argv[2];
  if (comando === 'up') {
    await umzug.up();
  } else {
    const hechas = await umzug.executed();
    const pendientes = await umzug.pending();
    console.log('Aplicadas:', hechas.map((m) => m.name).join(', ') || '(ninguna)');
    console.log('Pendientes:', pendientes.map((m) => m.name).join(', ') || '(ninguna)');
  }
  await sequelize.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
