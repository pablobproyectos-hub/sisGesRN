const express = require('express');
const asyncHandler = require('../utils/asyncHandler');
const AppError = require('../utils/AppError');
const { tokenDelHeader, verificarTokenAdmin } = require('../utils/tokens');
const { limiteLogin } = require('../config/seguridad');
const admin = require('../services/admin.service');

/**
 * Panel del dueño del sistema (/api/admin). Si no están ADMIN_EMAIL y
 * ADMIN_PASSWORD_HASH en el entorno, todo responde 404.
 */
const router = express.Router();

router.use((req, res, next) => (admin.configurado() ? next() : next(AppError.notFound('Ruta de API no encontrada', 'RUTA_NO_ENCONTRADA'))));

router.post(
  '/login',
  limiteLogin,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    res.json(await admin.login(email, password));
  })
);

router.use((req, res, next) => {
  const token = tokenDelHeader(req.headers.authorization);
  try {
    const datos = token && verificarTokenAdmin(token);
    if (!datos || !datos.admin || datos.email !== (process.env.ADMIN_EMAIL || '').trim().toLowerCase()) throw new Error();
    next();
  } catch {
    next(AppError.unauthorized('Iniciá sesión en el panel', 'TOKEN_INVALIDO'));
  }
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const idComercio = (req) => {
  if (!UUID.test(req.params.id || '')) throw AppError.notFound('Comercio no encontrado');
  return req.params.id;
};

router.get('/comercios', asyncHandler(async (req, res) => res.json(await admin.listar())));
router.post('/comercios', asyncHandler(async (req, res) => res.status(201).json(await admin.crear(req.body || {}))));
router.put('/comercios/:id/estado', asyncHandler(async (req, res) => res.json(await admin.cambiarEstado(idComercio(req), (req.body || {}).estado))));
router.put(
  '/comercios/:id/funcionalidades/:clave',
  asyncHandler(async (req, res) => res.json(await admin.cambiarFuncionalidad(idComercio(req), req.params.clave, (req.body || {}).habilitada)))
);
router.post(
  '/comercios/:id/clave-admin',
  asyncHandler(async (req, res) => res.json(await admin.resetearClaveAdmin(idComercio(req), (req.body || {}).password)))
);

module.exports = router;
