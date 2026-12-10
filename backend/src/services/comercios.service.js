const { sequelize, Comercio, Rol, Usuario, MedioPago } = require('../models');
const { MEDIOS_INICIALES } = require('../db/migraciones/0002-pagos-caja-compras-cierres');
const AppError = require('../utils/AppError');
const { hashPassword } = require('./auth.service');
const { normalizarUsuario, USUARIO_VALIDO } = require('../utils/usuario');

/**
 * Crea un comercio con su rol Administrador y su primer usuario. Lo usan
 * el script crearComercio.js y los datos de demo; más adelante, el panel /admin.
 */
async function crearComercio({ nombre, slug, rubro, atributo1Nombre = null, atributo2Nombre = null, admin }) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug || '')) {
    throw AppError.badRequest('El slug solo puede tener minúsculas, números y guiones');
  }
  const usuarioAdmin = normalizarUsuario(admin.usuario);
  if (!USUARIO_VALIDO.test(usuarioAdmin)) {
    throw AppError.badRequest('El usuario va de 3 a 30 letras o números, sin espacios');
  }
  const passwordHash = await hashPassword(admin.password);
  return sequelize.transaction(async (transaction) => {
    const comercio = await Comercio.create({ nombre, slug, rubro, atributo1Nombre, atributo2Nombre }, { transaction });
    const rol = await Rol.create({ comercioId: comercio.id, nombre: 'Administrador', esAdmin: true, permisos: [] }, { transaction });
    const usuario = await Usuario.create(
      { comercioId: comercio.id, rolId: rol.id, nombre: admin.nombre, usuario: usuarioAdmin, passwordHash },
      { transaction }
    );
    await MedioPago.bulkCreate(
      [
        ...MEDIOS_INICIALES.map(([nombreMedio, esEfectivo], orden) => ({ comercioId: comercio.id, nombre: nombreMedio, esEfectivo, orden, pideCuenta: nombreMedio === 'Transferencia' })),
        { comercioId: comercio.id, nombre: 'Cuenta corriente', esEfectivo: false, esCuentaCorriente: true, orden: MEDIOS_INICIALES.length },
      ],
      { transaction }
    );
    return { comercio, rol, usuario };
  });
}

// --- Datos públicos del comercio (los ve el cliente en la tienda) -----------------------
const CAMPOS_DATOS = { nombre: 80, whatsapp: 30, instagram: 60, direccion: 160, horario: 160, presentacion: 600 };

function datosPublicos(c) {
  return {
    nombre: c.nombre,
    slug: c.slug,
    whatsapp: c.whatsapp,
    instagram: c.instagram,
    direccion: c.direccion,
    horario: c.horario,
    presentacion: c.presentacion,
  };
}

async function datos(comercioId) {
  const c = await Comercio.findByPk(comercioId);
  return { ...datosPublicos(c), zonaHoraria: c.zonaHoraria, plazoCuentaDias: c.plazoCuentaDias };
}

async function guardarDatos(comercioId, entrada = {}) {
  const c = await Comercio.findByPk(comercioId);
  const campos = {};
  for (const [campo, max] of Object.entries(CAMPOS_DATOS)) {
    if (entrada[campo] === undefined) continue;
    const v = typeof entrada[campo] === 'string' ? entrada[campo].trim().slice(0, max) : '';
    campos[campo] = v || null;
  }
  if ('nombre' in campos && !campos.nombre) throw AppError.badRequest('El nombre del comercio no puede quedar vacío');
  if (entrada.plazoCuentaDias !== undefined) {
    const dias = Number(entrada.plazoCuentaDias);
    if (!Number.isInteger(dias) || dias < 1 || dias > 365) throw AppError.badRequest('El plazo tiene que ser de 1 a 365 días');
    campos.plazoCuentaDias = dias;
  }
  if (campos.whatsapp) campos.whatsapp = campos.whatsapp.replace(/[^\d+]/g, '') || null;
  if (campos.instagram) {
    campos.instagram = campos.instagram.replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/[/?#].*$/, '') || null;
  }
  await c.update(campos);
  return datos(comercioId);
}

module.exports = { crearComercio, datos, guardarDatos, datosPublicos };
