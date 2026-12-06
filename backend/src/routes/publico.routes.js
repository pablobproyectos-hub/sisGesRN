const express = require('express');
const resolverComercio = require('../middlewares/resolverComercio');
const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/auth.service');
const { limiteLogin } = require('../config/seguridad');
const exigirFuncionalidad = require('../middlewares/exigirFuncionalidad');
const funcionalidades = require('../services/funcionalidades.service');
const tienda = require('../services/tienda.service');

// Rutas sin sesión, bajo /api/c/:slug (el comercio sale de la URL).
const router = express.Router({ mergeParams: true });
router.use(resolverComercio);

router.get(
  '/',
  asyncHandler(async (req, res) =>
    res.json({ nombre: req.comercio.nombre, slug: req.comercio.slug, tienda: await funcionalidades.estaHabilitada(req.comercio.id, 'tienda_online') })
  )
);

// --- Tienda online (catálogo público) -------------------------------------------------
const conTienda = exigirFuncionalidad('tienda_online');
router.get('/tienda', conTienda, asyncHandler(async (req, res) => res.json(await tienda.info(req.comercio))));
router.get('/tienda/productos', conTienda, asyncHandler(async (req, res) => res.json(await tienda.productos(req.comercio, req.query))));
router.get('/tienda/productos/:codigo', conTienda, asyncHandler(async (req, res) => res.json(await tienda.producto(req.comercio, req.params.codigo))));

router.post(
  '/auth/login',
  limiteLogin,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    res.json(await authService.login(req.comercio, email, password));
  })
);

module.exports = router;
