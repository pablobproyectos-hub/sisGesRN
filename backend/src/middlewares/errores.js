const AppError = require('../utils/AppError');
const { LIMITE_BYTES_FOTO } = require('../services/almacenamiento');

/** Manejador central de errores: respuestas { error: { mensaje, codigo } }. */
// eslint-disable-next-line no-unused-vars
function manejadorErrores(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ error: { mensaje: err.message, codigo: err.codigo } });
  }
  if (err.code === 'LIMIT_FILE_SIZE') {
    const mb = Math.round(LIMITE_BYTES_FOTO / (1024 * 1024));
    return res.status(400).json({ error: { mensaje: `La foto supera ${mb} MB`, codigo: 'FOTO_DEMASIADO_GRANDE' } });
  }
  if (err.name === 'MulterError') {
    return res.status(400).json({ error: { mensaje: 'Archivo inválido', codigo: 'SUBIDA_INVALIDA' } });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ error: { mensaje: 'Pedido demasiado grande', codigo: 'PAYLOAD_DEMASIADO_GRANDE' } });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { mensaje: 'JSON mal formado', codigo: 'JSON_INVALIDO' } });
  }
  if (err.name === 'SequelizeUniqueConstraintError') {
    return res.status(409).json({ error: { mensaje: 'Ya existe un registro con esos datos', codigo: 'DUPLICADO' } });
  }
  if (err.name === 'SequelizeValidationError') {
    return res.status(400).json({ error: { mensaje: err.errors.map((e) => e.message).join('; '), codigo: 'DATOS_INVALIDOS' } });
  }
  console.error('Error no controlado:', err);
  return res.status(500).json({ error: { mensaje: 'Error interno del servidor', codigo: 'ERROR_INTERNO' } });
}

module.exports = manejadorErrores;
