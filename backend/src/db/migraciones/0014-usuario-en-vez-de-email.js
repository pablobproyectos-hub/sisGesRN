const { normalizarUsuario } = require('../../utils/usuario');

/**
 * usuarios.email pasa a ser usuarios.usuario. A las cuentas que ya existen les
 * queda como usuario lo que iba antes de la @ (con un número si se repite).
 * La contraseña no cambia.
 */
async function up({ context: qi }) {
  await qi.sequelize.transaction(async (transaction) => {
    await qi.renameColumn('usuarios', 'email', 'usuario', { transaction });
    const [filas] = await qi.sequelize.query('SELECT id, "comercioId", usuario FROM usuarios ORDER BY id', { transaction });
    const usados = new Set();
    for (const f of filas) {
      let base = normalizarUsuario(f.usuario.split('@')[0]).replace(/[^a-z0-9._-]/g, '').slice(0, 27);
      if (base.length < 3) base = `usuario${f.id}`;
      let usuario = base;
      for (let n = 2; usados.has(`${f.comercioId}/${usuario}`); n++) usuario = `${base}${n}`;
      usados.add(`${f.comercioId}/${usuario}`);
      await qi.sequelize.query('UPDATE usuarios SET usuario = :usuario WHERE id = :id', { replacements: { usuario, id: f.id }, transaction });
    }
  });
}
async function down({ context: qi }) {
  await qi.renameColumn('usuarios', 'usuario', 'email');
}
module.exports = { up, down };
