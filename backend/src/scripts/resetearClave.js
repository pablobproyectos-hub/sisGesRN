/**
 * Cambia la contraseña de un usuario (por ejemplo, si la dueña se olvidó la suya
 * y no queda otro administrador que se la cambie desde el panel).
 *
 *   npm run resetear-clave -- usuario "nueva contraseña"
 *
 * Se corre desde la PC apuntando a la base de producción (ver DESPLIEGUE.md).
 */
const { sequelize, Usuario } = require('../models');
const { hashPassword } = require('../services/auth.service');
const { normalizarUsuario } = require('../utils/usuario');

(async () => {
  const [usuario, password] = process.argv.slice(2);
  if (!usuario || !password) {
    console.log('Uso: npm run resetear-clave -- usuario "nueva contraseña"');
    process.exitCode = 1;
    return;
  }
  const usuarios = await Usuario.findAll({ where: { usuario: normalizarUsuario(usuario) } });
  if (usuarios.length !== 1) {
    console.error(usuarios.length ? 'Hay más de un usuario con ese nombre.' : 'No existe un usuario con ese nombre.');
    process.exitCode = 1;
    return;
  }
  await usuarios[0].update({ passwordHash: await hashPassword(password) });
  console.log(`Contraseña actualizada para ${usuarios[0].usuario}.`);
})()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
