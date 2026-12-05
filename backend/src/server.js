const app = require('./app');
const { sequelize } = require('./models');
const { ejecutarMigraciones } = require('./db/migrar');

const PUERTO = Number(process.env.PORT) || 3000;

(async () => {
  await sequelize.authenticate();
  await ejecutarMigraciones();
  app.listen(PUERTO, '0.0.0.0', () => console.log(`Servidor escuchando en http://localhost:${PUERTO}`));
})().catch((err) => {
  console.error('No se pudo arrancar el servidor:', err.message);
  process.exit(1);
});
