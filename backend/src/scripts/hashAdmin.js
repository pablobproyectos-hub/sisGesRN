/**
 * Genera el hash de la contraseña del panel /admin.
 *   npm run admin:hash -- "mi contraseña larga"
 * Copiá el resultado en ADMIN_PASSWORD_HASH (en .env o en el servidor).
 * La contraseña no se guarda en ningún lado.
 */
const bcrypt = require('bcryptjs');

const password = process.argv[2];
if (!password || password.length < 12) {
  console.error('Uso: npm run admin:hash -- "contraseña de 12 caracteres o más"');
  process.exit(1);
}
console.log(bcrypt.hashSync(password, 12));
