const { sequelize, Comercio, Rol, Usuario } = require('../models');
const AppError = require('../utils/AppError');
const { hashPassword } = require('./auth.service');

/**
 * Crea un comercio con su rol Administrador y su primer usuario. Lo usan
 * el script crearComercio.js y los datos de demo; más adelante, el panel /admin.
 */
async function crearComercio({ nombre, slug, rubro, atributo1Nombre = null, atributo2Nombre = null, admin }) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug || '')) {
    throw AppError.badRequest('El slug solo puede tener minúsculas, números y guiones');
  }
  const passwordHash = await hashPassword(admin.password);
  return sequelize.transaction(async (transaction) => {
    const comercio = await Comercio.create({ nombre, slug, rubro, atributo1Nombre, atributo2Nombre }, { transaction });
    const rol = await Rol.create({ comercioId: comercio.id, nombre: 'Administrador', esAdmin: true, permisos: [] }, { transaction });
    const usuario = await Usuario.create(
      { comercioId: comercio.id, rolId: rol.id, nombre: admin.nombre, email: admin.email.trim().toLowerCase(), passwordHash },
      { transaction }
    );
    return { comercio, rol, usuario };
  });
}

module.exports = { crearComercio };
