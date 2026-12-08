/**
 * Cambia la contraseña de un usuario (por ejemplo, si la dueña se olvidó la suya
 * y no queda otro administrador que se la cambie desde el panel).
 *
 *   npm run resetear-clave -- email@dueña.com "nueva contraseña"
 *
 * Se corre desde la PC apuntando a la base de producción (ver DESPLIEGUE.md).
 */
const { sequelize, Usuario } = require('../models');
const { hashPassword } = require('../services/auth.service');

(async () => {
  const [email, password] = process.argv.slice(2);
  if (!email || !password) {
    console.log('Uso: npm run resetear-clave -- email "nueva contraseña"');
    process.exitCode = 1;
    return;
  }
  const usuarios = await Usuario.findAll({ where: { email: email.trim().toLowerCase() } });
  if (usuarios.length !== 1) {
    console.error(usuarios.length ? 'Hay más de un usuario con ese email.' : 'No existe un usuario con ese email.');
    process.exitCode = 1;
    return;
  }
  await usuarios[0].update({ passwordHash: await hashPassword(password) });
  console.log(`Contraseña actualizada para ${usuarios[0].email}.`);
})()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
