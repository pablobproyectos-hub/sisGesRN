/** Nombre de usuario para ingresar: sin mayúsculas ni acentos, así "Lucía" y "lucia" son lo mismo. */
const normalizarUsuario = (v) =>
  typeof v === 'string' ? v.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') : '';

const USUARIO_VALIDO = /^[a-z0-9._-]{3,30}$/;

module.exports = { normalizarUsuario, USUARIO_VALIDO };
