const { Op } = require('sequelize');
const AppError = require('../utils/AppError');
const { Usuario, Rol } = require('../models');
const { conComercio } = require('../utils/scopeComercio');
const { PERMISOS, CLAVES_PERMISOS, esPermisoConocido } = require('../config/permisos');
const { hashPassword } = require('./auth.service');
const { normalizarUsuario, USUARIO_VALIDO } = require('../utils/usuario');

/**
 * Usuarios y roles de un comercio. Reglas que protegen al negocio:
 *  - El rol "Administrador" (esAdmin) no se edita ni se borra: tiene todo.
 *  - Siempre tiene que quedar al menos un administrador activo.
 *  - Nadie puede darse de baja ni quitarse el rol de administrador a sí mismo.
 *  - Un rol con gente asignada no se puede borrar.
 * Dar de baja a alguien corta sus sesiones abiertas (lo revisa `autenticar`).
 */
const limpiar = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const USUARIO_MAL = 'El usuario va de 3 a 30 letras o números, sin espacios (se pueden usar . _ -)';

const filaUsuario = (u) => ({
  id: u.id,
  nombre: u.nombre,
  usuario: u.usuario,
  activo: u.activo,
  ultimoLogin: u.ultimoLogin || null,
  rol: u.rol ? { id: u.rol.id, nombre: u.rol.nombre, esAdmin: Boolean(u.rol.esAdmin) } : null,
});

const filaRol = (r, cantidad = 0) => ({
  id: r.id,
  nombre: r.nombre,
  esAdmin: Boolean(r.esAdmin),
  permisos: r.esAdmin ? [...CLAVES_PERMISOS] : (r.permisos || []).filter(esPermisoConocido),
  topeDescuento: r.topeDescuento == null ? null : Number(r.topeDescuento),
  usuarios: cantidad,
});

async function listar(comercioId) {
  const lista = await Usuario.findAll({
    where: conComercio(comercioId),
    include: [{ model: Rol, as: 'rol' }],
    attributes: ['id', 'nombre', 'usuario', 'activo', 'ultimoLogin', 'rolId'],
    order: [['activo', 'DESC'], ['nombre', 'ASC']],
  });
  return lista.map(filaUsuario);
}

async function roles(comercioId) {
  const [lista, usuarios] = await Promise.all([
    Rol.findAll({ where: conComercio(comercioId), order: [['esAdmin', 'DESC'], ['nombre', 'ASC']] }),
    Usuario.findAll({ where: conComercio(comercioId, { activo: true }), attributes: ['rolId'] }),
  ]);
  const cuenta = new Map();
  for (const u of usuarios) cuenta.set(u.rolId, (cuenta.get(u.rolId) || 0) + 1);
  return { roles: lista.map((r) => filaRol(r, cuenta.get(r.id) || 0)), permisos: PERMISOS };
}

async function rolDelComercio(comercioId, rolId) {
  const rol = await Rol.findOne({ where: conComercio(comercioId, { id: rolId }) });
  if (!rol) throw AppError.badRequest('Elegí un rol de la lista', 'ROL_INVALIDO');
  return rol;
}

/** Cuántos administradores activos hay, sin contar a `excepto` (un usuario que está por dejar de serlo). */
async function otrosAdminsActivos(comercioId, excepto) {
  const admins = await Usuario.findAll({
    where: conComercio(comercioId, { activo: true, id: { [Op.ne]: excepto } }),
    include: [{ model: Rol, as: 'rol', where: { esAdmin: true }, attributes: ['id'] }],
    attributes: ['id'],
  });
  return admins.length;
}

async function crear(comercioId, datos) {
  const nombre = limpiar(datos.nombre, 80);
  const usuario = normalizarUsuario(datos.usuario);
  if (!nombre) throw AppError.badRequest('Poné el nombre');
  if (!USUARIO_VALIDO.test(usuario)) throw AppError.badRequest(USUARIO_MAL);
  const rol = await rolDelComercio(comercioId, Number(datos.rolId));
  const passwordHash = await hashPassword(datos.password);
  if (await Usuario.findOne({ where: conComercio(comercioId, { usuario }), attributes: ['id'] })) {
    throw AppError.conflict('Ese nombre de usuario ya está en uso', 'USUARIO_REPETIDO');
  }
  const u = await Usuario.create({ comercioId, rolId: rol.id, nombre, usuario, passwordHash });
  u.rol = rol;
  return filaUsuario(u);
}

async function editar(comercioId, quienEdita, id, datos) {
  const u = await Usuario.findOne({ where: conComercio(comercioId, { id }), include: [{ model: Rol, as: 'rol' }] });
  if (!u) throw AppError.notFound('No encontramos a esa persona');
  const cambios = {};
  if (datos.nombre !== undefined) {
    cambios.nombre = limpiar(datos.nombre, 80);
    if (!cambios.nombre) throw AppError.badRequest('Poné el nombre');
  }
  if (datos.usuario !== undefined) {
    const usuario = normalizarUsuario(datos.usuario);
    if (!USUARIO_VALIDO.test(usuario)) throw AppError.badRequest(USUARIO_MAL);
    if (usuario !== u.usuario && (await Usuario.findOne({ where: conComercio(comercioId, { usuario }), attributes: ['id'] }))) {
      throw AppError.conflict('Ese nombre de usuario ya está en uso', 'USUARIO_REPETIDO');
    }
    cambios.usuario = usuario;
  }
  let rolNuevo = u.rol;
  if (datos.rolId !== undefined && Number(datos.rolId) !== u.rolId) {
    rolNuevo = await rolDelComercio(comercioId, Number(datos.rolId));
    cambios.rolId = rolNuevo.id;
  }
  if (datos.activo !== undefined) cambios.activo = Boolean(datos.activo);

  const dejaDeSerAdmin = u.rol.esAdmin && u.activo && (cambios.activo === false || !rolNuevo.esAdmin);
  if (dejaDeSerAdmin) {
    if (u.id === quienEdita) {
      throw AppError.badRequest('No podés darte de baja ni quitarte el rol de administrador a vos mismo', 'AUTO_BAJA');
    }
    if ((await otrosAdminsActivos(comercioId, u.id)) === 0) {
      throw AppError.badRequest('Tiene que quedar al menos un administrador activo', 'ULTIMO_ADMIN');
    }
  }
  if (cambios.activo === false && u.id === quienEdita) {
    throw AppError.badRequest('No podés darte de baja a vos mismo', 'AUTO_BAJA');
  }
  await u.update(cambios);
  u.rol = rolNuevo;
  return filaUsuario(u);
}

async function cambiarClave(comercioId, id, password) {
  const u = await Usuario.findOne({ where: conComercio(comercioId, { id }) });
  if (!u) throw AppError.notFound('No encontramos a esa persona');
  await u.update({ passwordHash: await hashPassword(password) });
  return { ok: true };
}

async function guardarRol(comercioId, id, datos) {
  const existente = id ? await Rol.findOne({ where: conComercio(comercioId, { id }) }) : null;
  if (id && !existente) throw AppError.notFound('No encontramos ese rol');
  if (existente?.esAdmin) throw AppError.badRequest('El rol de administrador tiene todo y no se puede cambiar', 'ROL_ADMIN');

  const nombre = limpiar(datos.nombre, 60);
  if (!nombre) throw AppError.badRequest('Poné el nombre del rol');
  if (!Array.isArray(datos.permisos)) throw AppError.badRequest('Elegí qué puede hacer este rol');
  const desconocido = datos.permisos.find((p) => !esPermisoConocido(p));
  if (desconocido) throw AppError.badRequest(`Permiso desconocido: ${desconocido}`);
  const permisos = CLAVES_PERMISOS.filter((c) => datos.permisos.includes(c));

  let topeDescuento = null;
  if (datos.topeDescuento !== null && datos.topeDescuento !== undefined && datos.topeDescuento !== '') {
    topeDescuento = Number(datos.topeDescuento);
    if (!Number.isFinite(topeDescuento) || topeDescuento < 0 || topeDescuento > 100) {
      throw AppError.badRequest('El tope de descuento va de 0 a 100 %');
    }
  }
  const repetido = await Rol.findOne({
    where: conComercio(comercioId, { nombre: { [Op.iLike]: nombre.replace(/[%_\\]/g, (x) => `\\${x}`) }, ...(id ? { id: { [Op.ne]: id } } : {}) }),
    attributes: ['id'],
  });
  if (repetido) throw AppError.conflict('Ya hay un rol con ese nombre', 'ROL_REPETIDO');

  const rol = existente ? await existente.update({ nombre, permisos, topeDescuento }) : await Rol.create({ comercioId, nombre, esAdmin: false, permisos, topeDescuento });
  const cantidad = await Usuario.count({ where: conComercio(comercioId, { rolId: rol.id, activo: true }) });
  return filaRol(rol, cantidad);
}

async function borrarRol(comercioId, id) {
  const rol = await Rol.findOne({ where: conComercio(comercioId, { id }) });
  if (!rol) throw AppError.notFound('No encontramos ese rol');
  if (rol.esAdmin) throw AppError.badRequest('El rol de administrador no se puede borrar', 'ROL_ADMIN');
  if ((await Usuario.count({ where: conComercio(comercioId, { rolId: id }) })) > 0) {
    throw AppError.conflict('Hay personas con este rol. Pasalas a otro rol antes de borrarlo.', 'ROL_EN_USO');
  }
  await rol.destroy();
}

module.exports = { listar, roles, crear, editar, cambiarClave, guardarRol, borrarRol };
