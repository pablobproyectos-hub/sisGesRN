const express = require('express');
const resolverComercio = require('../middlewares/resolverComercio');
const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/auth.service');
const { limiteLogin, limitePedidos } = require('../config/seguridad');
const exigirFuncionalidad = require('../middlewares/exigirFuncionalidad');
const funcionalidades = require('../services/funcionalidades.service');
const tienda = require('../services/tienda.service');
const pedidos = require('../services/pedidos.service');
const pagos = require('../services/pagos.service');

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

// Pedidos online: se crean sin sesión; el "token" del ticket es la llave para verlo o cancelarlo.
router.post('/tienda/pedidos', conTienda, limitePedidos, asyncHandler(async (req, res) => res.status(201).json(await pedidos.crear(req.comercio, req.body || {}))));
router.get('/tienda/pedidos/:token', conTienda, asyncHandler(async (req, res) => res.json(await pedidos.porToken(req.comercio, req.params.token))));
router.post('/tienda/pedidos/:token/cancelar', conTienda, asyncHandler(async (req, res) => res.json(await pedidos.cancelarPorToken(req.comercio, req.params.token))));
// Aviso del proveedor de pagos (Mercado Pago): se completa en services/pagos.service.js.
router.post('/tienda/pagos/notificacion', asyncHandler(async (req, res) => res.json(await pagos.procesarNotificacion(req))));

router.post(
  '/auth/login',
  limiteLogin,
  asyncHandler(async (req, res) => {
    const { usuario, password } = req.body || {};
    res.json(await authService.login(req.comercio, usuario, password));
  })
);

module.exports = router;
