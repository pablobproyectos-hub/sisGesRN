const request = require('supertest');
const app = require('../src/app');
const { sequelize, Rol, Usuario, TipoProducto, Caracteristica, OpcionCaracteristica, TipoCaracteristica, ValorAtributo } = require('../src/models');
const { umzug } = require('../src/db/migrar');
const { crearComercio } = require('../src/services/comercios.service');
const { hashPassword } = require('../src/services/auth.service');

/**
 * Vacía la base de TEST y la recrea con las migraciones (así se prueban
 * también las migraciones). Protección: solo corre si la base tiene "test" en el nombre.
 */
async function resetDb() {
  const nombre = sequelize.config.database || '';
  if (!/test/i.test(nombre)) throw new Error(`Tests abortados: la base "${nombre}" no parece de pruebas`);
  await sequelize.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await umzug.up();
}

const PASSWORD = 'clave-de-prueba-123';

/** Crea un comercio de ropa de prueba con su catálogo básico y devuelve ids útiles + token. */
async function crearComercioDePrueba(slug = 'local-prueba') {
  const { comercio, usuario } = await crearComercio({
    nombre: `Comercio ${slug}`,
    slug,
    rubro: 'ropa',
    atributo1Nombre: 'Talle',
    atributo2Nombre: 'Color',
    admin: { nombre: 'Dueña', email: `admin@${slug}.test`, password: PASSWORD },
  });
  const c = comercio.id;
  const remera = await TipoProducto.create({ comercioId: c, nombre: 'Remera' });
  const pantalon = await TipoProducto.create({ comercioId: c, nombre: 'Pantalón' });
  const cuello = await Caracteristica.create({ comercioId: c, nombre: 'Cuello', multiple: false, orden: 1 });
  const detalles = await Caracteristica.create({ comercioId: c, nombre: 'Detalles', multiple: true, orden: 2 });
  const op = async (car, nombre, orden) => OpcionCaracteristica.create({ comercioId: c, caracteristicaId: car.id, nombre, orden });
  const cuelloV = await op(cuello, 'Cuello V', 0);
  const cuelloRedondo = await op(cuello, 'Cuello redondo', 1);
  const brillos = await op(detalles, 'Con brillos', 0);
  const flecos = await op(detalles, 'Con flecos', 1);
  await TipoCaracteristica.bulkCreate([
    { tipoId: remera.id, caracteristicaId: cuello.id, orden: 0 },
    { tipoId: remera.id, caracteristicaId: detalles.id, orden: 1 },
  ]);
  const val = async (atributo, nombre, codigo, orden) => ValorAtributo.create({ comercioId: c, atributo, nombre, codigo, orden });
  const S = await val(1, 'S', 'S', 0);
  const M = await val(1, 'M', 'M', 1);
  const L = await val(1, 'L', 'L', 2);
  const negro = await val(2, 'Negro', 'N', 0);
  const blanco = await val(2, 'Blanco', 'B', 1);

  const login = await request(app).post(`/api/c/${slug}/auth/login`).send({ email: `admin@${slug}.test`, password: PASSWORD });
  return {
    comercio,
    usuario,
    token: login.body.token,
    tipos: { remera, pantalon },
    car: { cuello, detalles },
    op: { cuelloV, cuelloRedondo, brillos, flecos },
    v: { S, M, L, negro, blanco },
  };
}

/** Crea un usuario con un rol limitado (para probar permisos). */
async function crearUsuarioConPermisos(datos, permisos, slug) {
  const rol = await Rol.create({ comercioId: datos.comercio.id, nombre: `Rol ${permisos.join(',')}`, esAdmin: false, permisos });
  const email = `vendedor${rol.id}@${slug}.test`;
  await Usuario.create({ comercioId: datos.comercio.id, rolId: rol.id, nombre: 'Vendedor', email, passwordHash: await hashPassword(PASSWORD) });
  const login = await request(app).post(`/api/c/${slug}/auth/login`).send({ email, password: PASSWORD });
  return login.body.token;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

module.exports = { app, request, sequelize, resetDb, crearComercioDePrueba, crearUsuarioConPermisos, auth, PASSWORD };
