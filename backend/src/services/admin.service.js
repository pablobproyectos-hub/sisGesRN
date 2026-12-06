const bcrypt = require('bcryptjs');
const { QueryTypes } = require('sequelize');
const { sequelize, Comercio, Usuario, Rol } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { firmarTokenAdmin } = require('../utils/tokens');
const { FUNCIONALIDADES } = require('../config/funcionalidades');
const funcionalidades = require('./funcionalidades.service');
const { crearComercio } = require('./comercios.service');
const { hashPassword } = require('./auth.service');

/**
 * Panel /admin: lo usa SOLO el dueño del sistema para dar de alta comercios,
 * activar módulos y ayudar si alguien pierde la contraseña.
 * Credenciales en variables de entorno (ADMIN_EMAIL y ADMIN_PASSWORD_HASH,
 * generado con `npm run admin:hash`). Sin esas variables, el panel no existe.
 */
let hashFalso = null;
const HASH_FALSO = () => (hashFalso ||= bcrypt.hashSync('panel-admin-inexistente', 10));

function configurado() {
  return Boolean(process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD_HASH);
}

async function login(email, password) {
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) throw AppError.badRequest('Completá email y contraseña');
  const esperado = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const ok = await bcrypt.compare(password, configurado() ? process.env.ADMIN_PASSWORD_HASH : HASH_FALSO());
  if (!configurado() || !ok || email.trim().toLowerCase() !== esperado) {
    throw AppError.unauthorized('Email o contraseña incorrectos', 'CREDENCIALES_INVALIDAS');
  }
  return { token: firmarTokenAdmin(esperado) };
}

async function listar() {
  const comercios = await sequelize.query(
    `SELECT c.id, c.nombre, c.slug, c.rubro, c.estado, c."createdAt",
       (SELECT COUNT(*) FROM usuarios u WHERE u."comercioId" = c.id AND u.activo) AS usuarios,
       (SELECT COUNT(*) FROM modelos m WHERE m."comercioId" = c.id AND m.activo) AS modelos,
       (SELECT COALESCE(SUM(v.stock),0) FROM variantes v WHERE v."comercioId" = c.id AND v.activo) AS unidades,
       (SELECT COUNT(*) FROM ventas v WHERE v."comercioId" = c.id AND v."anuladaEn" IS NULL AND v."createdAt" > now() - interval '30 days') AS "ventas30",
       (SELECT MAX(v."createdAt") FROM ventas v WHERE v."comercioId" = c.id) AS "ultimaVenta",
       (SELECT MAX(u."ultimoLogin") FROM usuarios u WHERE u."comercioId" = c.id) AS "ultimoIngreso"
     FROM comercios c ORDER BY c."createdAt" DESC`,
    { type: QueryTypes.SELECT }
  );
  const res = [];
  for (const c of comercios) {
    res.push({
      ...c,
      usuarios: Number(c.usuarios),
      modelos: Number(c.modelos),
      unidades: Number(c.unidades),
      ventas30: Number(c.ventas30),
      funcionalidades: await funcionalidades.mapaHabilitadas(c.id),
    });
  }
  return { comercios: res, funcionalidades: FUNCIONALIDADES.map((f) => ({ clave: f.clave, nombre: f.nombre, descripcion: f.descripcion })) };
}

async function crear(datos = {}) {
  const nombre = typeof datos.nombre === 'string' ? datos.nombre.trim().slice(0, 80) : '';
  const slug = typeof datos.slug === 'string' ? datos.slug.trim().toLowerCase() : '';
  const admin = datos.admin || {};
  if (!nombre) throw AppError.badRequest('Poné el nombre del comercio');
  if (typeof admin.email !== 'string' || !/^\S+@\S+\.\S+$/.test(admin.email)) throw AppError.badRequest('Email del administrador inválido');
  if (await Comercio.findOne({ where: { slug } })) throw AppError.conflict('Ya existe un comercio con esa dirección', 'SLUG_EN_USO');
  const { comercio } = await crearComercio({
    nombre,
    slug,
    rubro: typeof datos.rubro === 'string' ? datos.rubro.trim().slice(0, 60) || null : null,
    atributo1Nombre: typeof datos.atributo1Nombre === 'string' ? datos.atributo1Nombre.trim().slice(0, 30) || null : null,
    atributo2Nombre: typeof datos.atributo2Nombre === 'string' ? datos.atributo2Nombre.trim().slice(0, 30) || null : null,
    admin: { nombre: (admin.nombre || 'Administrador').toString().slice(0, 80), email: admin.email, password: admin.password },
  });
  return { id: comercio.id, slug: comercio.slug };
}

async function comercio(id) {
  const c = await Comercio.findByPk(id);
  if (!c) throw AppError.notFound('Comercio no encontrado');
  return c;
}

async function cambiarEstado(id, estado) {
  if (!['activo', 'suspendido'].includes(estado)) throw AppError.badRequest('Estado inválido');
  const c = await comercio(id);
  await c.update({ estado });
  return { id: c.id, estado };
}

async function cambiarFuncionalidad(id, clave, habilitada) {
  if (!FUNCIONALIDADES.some((f) => f.clave === clave)) throw AppError.badRequest('Módulo desconocido');
  await comercio(id);
  await funcionalidades.cambiar(id, clave, Boolean(habilitada));
  return funcionalidades.mapaHabilitadas(id);
}

/** Nueva contraseña para el primer administrador del comercio (si la perdió). */
async function resetearClaveAdmin(id, password) {
  await comercio(id);
  const usuario = await Usuario.findOne({
    where: conComercio(id, { activo: true }),
    include: [{ model: Rol, as: 'rol', where: { esAdmin: true } }],
    order: [['id', 'ASC']],
  });
  if (!usuario) throw AppError.notFound('El comercio no tiene administrador activo');
  await usuario.update({ passwordHash: await hashPassword(password) });
  return { email: usuario.email };
}

module.exports = { configurado, login, listar, crear, cambiarEstado, cambiarFuncionalidad, resetearClaveAdmin };
