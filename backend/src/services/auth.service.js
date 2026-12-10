const bcrypt = require('bcryptjs');
const AppError = require('../utils/AppError');
const { Usuario, Rol } = require('../models');
const { conComercio } = require('../utils/scopeComercio');
const { firmarTokenUsuario } = require('../utils/tokens');
const { normalizarUsuario } = require('../utils/usuario');

// Hash de una contraseña que no existe: compara igual aunque el usuario no
// exista, para no revelar por el tiempo de respuesta cuáles existen.
let hashFalso = null;
const HASH_FALSO = () => (hashFalso ||= bcrypt.hashSync('contraseña-que-no-existe', 10));

async function login(comercio, nombreUsuario, password) {
  if (typeof nombreUsuario !== 'string' || typeof password !== 'string' || !nombreUsuario || !password) {
    throw AppError.badRequest('Completá usuario y contraseña');
  }
  const usuario = await Usuario.findOne({
    where: conComercio(comercio.id, { usuario: normalizarUsuario(nombreUsuario) }),
    include: [{ model: Rol, as: 'rol' }],
  });
  const ok = await bcrypt.compare(password, usuario ? usuario.passwordHash : HASH_FALSO());
  if (!usuario || !ok || !usuario.activo) {
    throw AppError.unauthorized('Usuario o contraseña incorrectos', 'CREDENCIALES_INVALIDAS');
  }
  await usuario.update({ ultimoLogin: new Date() });
  return { token: firmarTokenUsuario(usuario) };
}

async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 6) {
    throw AppError.badRequest('La contraseña debe tener al menos 6 caracteres');
  }
  return bcrypt.hash(password, 10);
}

module.exports = { login, hashPassword };
