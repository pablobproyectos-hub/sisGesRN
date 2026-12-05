const AppError = require('../utils/AppError');
const { esPermisoConocido } = require('../config/permisos');

/**
 * Protege una ruta según los permisos del rol del usuario (ver
 * config/permisos.js). Va después de `autenticar`. Una clave desconocida
 * hace fallar el ARRANQUE del servidor, así un error de tipeo no deja una
 * ruta sin proteger.
 */
function exigirPermiso(...claves) {
  for (const clave of claves) {
    if (!esPermisoConocido(clave)) throw new Error(`exigirPermiso: permiso desconocido "${clave}"`);
  }
  return (req, res, next) => {
    const permisos = (req.usuario && req.usuario.permisos) || [];
    const falta = claves.find((c) => !permisos.includes(c));
    if (falta) return next(AppError.forbidden('No tenés permiso para esta acción', 'SIN_PERMISO'));
    next();
  };
}

/** Para chequear dentro de un service/controller (ej. ver costos). */
function tienePermiso(req, clave) {
  return Boolean(req.usuario && req.usuario.permisos.includes(clave));
}

module.exports = { exigirPermiso, tienePermiso };
