const { verificarTokenUsuario, tokenDelHeader } = require('../utils/tokens');
const AppError = require('../utils/AppError');
const { Usuario, Rol, Comercio } = require('../models');
const { permisosDeRol } = require('../config/permisos');

/**
 * Valida el JWT y deja en `req.usuario` = { id, nombre, comercioId, permisos }
 * y en `req.comercioId` el comercio (base de la separación de datos).
 *
 * En cada request se revalida contra la base que el usuario siga activo,
 * que su comercio siga activo y que pertenezca al comercio del token: así
 * dar de baja a alguien corta sus sesiones abiertas en el momento.
 * Varias sesiones a la vez (varios celulares) están permitidas.
 */
async function autenticar(req, res, next) {
  const token = tokenDelHeader(req.headers.authorization);
  if (!token) return next(AppError.unauthorized('Iniciá sesión para continuar', 'TOKEN_FALTANTE'));

  let payload;
  try {
    payload = verificarTokenUsuario(token);
  } catch {
    return next(AppError.unauthorized('La sesión venció. Volvé a ingresar.', 'TOKEN_INVALIDO'));
  }
  if (!Number.isInteger(payload.id) || !payload.comercioId) {
    return next(AppError.unauthorized('La sesión venció. Volvé a ingresar.', 'TOKEN_INVALIDO'));
  }

  try {
    const usuario = await Usuario.findByPk(payload.id, {
      attributes: ['id', 'nombre', 'activo', 'comercioId'],
      include: [
        { model: Rol, as: 'rol' },
        { model: Comercio, as: 'comercio', attributes: ['id', 'estado'] },
      ],
    });
    if (!usuario || !usuario.activo || usuario.comercioId !== payload.comercioId || usuario.comercio.estado !== 'activo') {
      return next(AppError.unauthorized('La sesión venció. Volvé a ingresar.', 'TOKEN_INVALIDO'));
    }
    req.usuario = {
      id: usuario.id,
      nombre: usuario.nombre,
      comercioId: usuario.comercioId,
      rol: { id: usuario.rol.id, nombre: usuario.rol.nombre, esAdmin: usuario.rol.esAdmin, topeDescuento: usuario.rol.topeDescuento },
      permisos: permisosDeRol(usuario.rol),
    };
    req.comercioId = usuario.comercioId;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = autenticar;
