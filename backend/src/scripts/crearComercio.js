/**
 * Alta de un comercio real con su usuario administrador (hasta que exista el panel /admin).
 *
 *   npm run crear-comercio -- "Nombre del local" slug-del-local usuario "contraseña" [Talle] [Color]
 *
 * Los dos últimos son los nombres de los atributos de variante (opcionales).
 */
const { sequelize } = require('../models');
const { ejecutarMigraciones } = require('../db/migrar');
const { crearComercio } = require('../services/comercios.service');

(async () => {
  const [nombre, slug, usuario, password, atributo1Nombre, atributo2Nombre] = process.argv.slice(2);
  if (!nombre || !slug || !usuario || !password) {
    console.log('Uso: npm run crear-comercio -- "Nombre" slug usuario "contraseña" [Atributo1] [Atributo2]');
    process.exitCode = 1;
    return;
  }
  await ejecutarMigraciones();
  const { comercio } = await crearComercio({ nombre, slug, atributo1Nombre, atributo2Nombre, admin: { nombre: 'Administración', usuario, password } });
  console.log(`Comercio creado. Ingreso: /c/${comercio.slug}`);
})()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
