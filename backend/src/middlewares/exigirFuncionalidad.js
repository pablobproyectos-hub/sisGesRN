const AppError = require('../utils/AppError');
const { esClaveConocida } = require('../config/funcionalidades');
const funcionalidades = require('../services/funcionalidades.service');

/** Protege rutas de un módulo activable (ej. 'tienda_online'). */
function exigirFuncionalidad(clave) {
  if (!esClaveConocida(clave)) throw new Error(`exigirFuncionalidad: clave desconocida "${clave}"`);
  return async (req, res, next) => {
    try {
      if (!(await funcionalidades.estaHabilitada(req.comercioId, clave))) {
        return next(AppError.forbidden('Este módulo no está habilitado para tu comercio', 'FUNCIONALIDAD_NO_HABILITADA'));
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = exigirFuncionalidad;
