const jwt = require('jsonwebtoken');
const { obtenerSecretoJwt } = require('../config/secreto');

// Algoritmo fijo al verificar: nunca se acepta lo que diga el header del token.
const ALGORITMO = 'HS256';
const EMISOR = 'sisges';
const AUDIENCIA_APP = 'sisges-app';

// Sesión larga: el uso principal es el celular propio. Cada request igual
// revalida contra la base que el usuario siga activo (ver autenticar).
const DURACION = () => process.env.JWT_EXPIRES_IN || '30d';

function firmarTokenUsuario(usuario) {
  return jwt.sign({ id: usuario.id, comercioId: usuario.comercioId }, obtenerSecretoJwt(), {
    algorithm: ALGORITMO,
    issuer: EMISOR,
    audience: AUDIENCIA_APP,
    expiresIn: DURACION(),
  });
}

function verificarTokenUsuario(token) {
  return jwt.verify(token, obtenerSecretoJwt(), { algorithms: [ALGORITMO], issuer: EMISOR, audience: AUDIENCIA_APP });
}

/** Extrae el token de `Authorization: Bearer <token>`, o null. */
function tokenDelHeader(header) {
  if (typeof header !== 'string') return null;
  const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/.exec(header.trim());
  return match ? match[1] : null;
}

module.exports = { firmarTokenUsuario, verificarTokenUsuario, tokenDelHeader };

// --- Panel /admin (dueño del sistema) ----------------------------------------------
// Audiencia distinta: un token de comercio nunca sirve en /admin y viceversa.
const AUDIENCIA_ADMIN = 'sisges-admin';

function firmarTokenAdmin(email) {
  return jwt.sign({ admin: true, email }, obtenerSecretoJwt(), { algorithm: ALGORITMO, issuer: EMISOR, audience: AUDIENCIA_ADMIN, expiresIn: '12h' });
}

function verificarTokenAdmin(token) {
  return jwt.verify(token, obtenerSecretoJwt(), { algorithms: [ALGORITMO], issuer: EMISOR, audience: AUDIENCIA_ADMIN });
}

module.exports.firmarTokenAdmin = firmarTokenAdmin;
module.exports.verificarTokenAdmin = verificarTokenAdmin;
