const { Comercio } = require('../models');
const AppError = require('../utils/AppError');

/**
 * Resuelve el comercio a partir del slug de la URL (/api/c/:slug/...). Solo
 * se usa en los puntos de entrada sin sesión (login). Una vez logueado,
 * el comercio viaja en el token.
 */
async function resolverComercio(req, res, next) {
  try {
    const slug = String(req.params.slug || '').toLowerCase();
    const comercio = slug ? await Comercio.findOne({ where: { slug } }) : null;
    if (!comercio || comercio.estado !== 'activo') {
      return next(AppError.notFound('No encontramos ningún comercio en esta dirección', 'COMERCIO_NO_ENCONTRADO'));
    }
    req.comercio = comercio;
    req.comercioId = comercio.id;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = resolverComercio;
