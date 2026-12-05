const bcrypt = require('bcryptjs');
const AppError = require('../utils/AppError');
const { Usuario, Rol } = require('../models');
const { conComercio } = require('../utils/scopeComercio');
const { firmarTokenUsuario } = require('../utils/tokens');

// Hash de una contraseña que no existe: compara igual aunque el email no
// exista, para no revelar por el tiempo de respuesta qué emails son válidos.
let hashFalso = null;
const HASH_FALSO = () => (hashFalso ||= bcrypt.hashSync('contraseña-que-no-existe', 10));

async function login(comercio, email, password) {
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    throw AppError.badRequest('Completá email y contraseña');
  }
  const usuario = await Usuario.findOne({
    where: conComercio(comercio.id, { email: email.trim().toLowerCase() }),
    include: [{ model: Rol, as: 'rol' }],
  });
  const ok = await bcrypt.compare(password, usuario ? usuario.passwordHash : HASH_FALSO());
  if (!usuario || !ok || !usuario.activo) {
    throw AppError.unauthorized('Email o contraseña incorrectos', 'CREDENCIALES_INVALIDAS');
  }
  await usuario.update({ ultimoLogin: new Date() });
  return { token: firmarTokenUsuario(usuario) };
}

async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8) {
    throw AppError.badRequest('La contraseña debe tener al menos 8 caracteres');
  }
  return bcrypt.hash(password, 10);
}

module.exports = { login, hashPassword };
