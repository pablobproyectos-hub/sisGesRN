const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR } = require('./rutas');

/**
 * Secreto de los JWT. En producción es obligatorio definir JWT_SECRET. En
 * desarrollo, si no está, se genera uno y se guarda en data/.jwt-secret
 * para que las sesiones sobrevivan a los reinicios.
 */
let cache = null;

function obtenerSecretoJwt() {
  if (cache) return cache;
  const delEntorno = process.env.JWT_SECRET;
  if (delEntorno) {
    if (delEntorno.length < 32) throw new Error('JWT_SECRET demasiado corto (mínimo 32 caracteres)');
    cache = delEntorno;
    return cache;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Falta JWT_SECRET en producción');
  }
  const archivo = path.join(DATA_DIR, '.jwt-secret');
  if (fs.existsSync(archivo)) {
    cache = fs.readFileSync(archivo, 'utf8').trim();
  } else {
    cache = crypto.randomBytes(48).toString('hex');
    fs.writeFileSync(archivo, cache, { mode: 0o600 });
  }
  return cache;
}

module.exports = { obtenerSecretoJwt };
