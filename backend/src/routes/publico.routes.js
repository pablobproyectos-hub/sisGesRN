const express = require('express');
const resolverComercio = require('../middlewares/resolverComercio');
const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/auth.service');
const { limiteLogin } = require('../config/seguridad');

// Rutas sin sesión, bajo /api/c/:slug (el comercio sale de la URL).
const router = express.Router({ mergeParams: true });
router.use(resolverComercio);

router.get('/', (req, res) => res.json({ nombre: req.comercio.nombre, slug: req.comercio.slug }));

router.post(
  '/auth/login',
  limiteLogin,
  asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    res.json(await authService.login(req.comercio, email, password));
  })
);

module.exports = router;
