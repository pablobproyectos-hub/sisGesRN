const express = require('express');
const multer = require('multer');
const asyncHandler = require('../utils/asyncHandler');
const { idEntero } = require('../utils/ids');
const autenticar = require('../middlewares/autenticar');
const { exigirPermiso, tienePermiso } = require('../middlewares/exigirPermiso');
const { Comercio } = require('../models');
const funcionalidades = require('../services/funcionalidades.service');
const catalogo = require('../services/catalogo.service');
const modelos = require('../services/modelos.service');
const busqueda = require('../services/busqueda.service');
const stock = require('../services/stock.service');
const ventas = require('../services/ventas.service');
const { LIMITE_BYTES_FOTO } = require('../services/almacenamiento');

/**
 * Rutas con sesión. El comercio sale SIEMPRE del token (req.comercioId),
 * nunca de algo que mande el navegador.
 */
const router = express.Router();
router.use(autenticar);

const subirFoto = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITE_BYTES_FOTO, files: 1 } }).single('foto');
const id = (req, nombre = 'id') => idEntero(req.params[nombre]);

// --- Sesión -----------------------------------------------------------------------
router.get(
  '/sesion',
  asyncHandler(async (req, res) => {
    const comercio = await Comercio.findByPk(req.comercioId);
    res.json({
      usuario: { id: req.usuario.id, nombre: req.usuario.nombre, rol: req.usuario.rol.nombre, permisos: req.usuario.permisos },
      comercio: { nombre: comercio.nombre, slug: comercio.slug },
      funcionalidades: await funcionalidades.mapaHabilitadas(req.comercioId),
    });
  })
);

// --- Configuración del catálogo ------------------------------------------------------
router.get('/catalogo', exigirPermiso('ver_productos'), asyncHandler(async (req, res) => res.json(await catalogo.obtenerConfig(req.comercioId))));

const config = exigirPermiso('configurar_catalogo');
router.post('/catalogo/tipos', config, asyncHandler(async (req, res) => res.status(201).json(await catalogo.guardarTipo(req.comercioId, null, req.body || {}))));
router.put('/catalogo/tipos/:id', config, asyncHandler(async (req, res) => res.json(await catalogo.guardarTipo(req.comercioId, id(req), req.body || {}))));
router.post('/catalogo/caracteristicas', config, asyncHandler(async (req, res) => res.status(201).json(await catalogo.guardarCaracteristica(req.comercioId, null, req.body || {}))));
router.put('/catalogo/caracteristicas/:id', config, asyncHandler(async (req, res) => res.json(await catalogo.guardarCaracteristica(req.comercioId, id(req), req.body || {}))));
router.put('/catalogo/opciones/:id', config, asyncHandler(async (req, res) => res.json(await catalogo.editarOpcion(req.comercioId, id(req), req.body || {}))));
router.post('/catalogo/valores', config, asyncHandler(async (req, res) => res.status(201).json(await catalogo.guardarValor(req.comercioId, null, req.body || {}))));
router.put('/catalogo/valores/:id', config, asyncHandler(async (req, res) => res.json(await catalogo.guardarValor(req.comercioId, id(req), req.body || {}))));

// --- Productos -------------------------------------------------------------------------
const ver = exigirPermiso('ver_productos');
const editar = exigirPermiso('editar_productos');

router.get('/modelos', ver, asyncHandler(async (req, res) => res.json(await busqueda.buscarModelos(req.comercioId, req.query))));
router.get('/modelos/:id', ver, asyncHandler(async (req, res) => res.json(await modelos.ficha(req.comercioId, id(req), { puedeVerCostos: tienePermiso(req, 'ver_costos') }))));
router.post(
  '/modelos',
  editar,
  exigirPermiso('ajustar_stock'),
  asyncHandler(async (req, res) => {
    const modelo = await modelos.crear(req.comercioId, req.usuario.id, req.body || {}, { puedeVerCostos: tienePermiso(req, 'ver_costos') });
    res.status(201).json({ id: modelo.id });
  })
);
router.put(
  '/modelos/:id',
  editar,
  asyncHandler(async (req, res) => {
    await modelos.editar(req.comercioId, id(req), req.body || {}, req.usuario.permisos);
    res.json(await modelos.ficha(req.comercioId, id(req), { puedeVerCostos: tienePermiso(req, 'ver_costos') }));
  })
);
router.post(
  '/modelos/:id/duplicar',
  editar,
  asyncHandler(async (req, res) => {
    const copia = await modelos.duplicar(req.comercioId, req.usuario.id, id(req));
    res.status(201).json({ id: copia.id });
  })
);
router.post(
  '/modelos/:id/stock',
  exigirPermiso('ajustar_stock'),
  asyncHandler(async (req, res) => {
    await modelos.cargarStock(req.comercioId, req.usuario.id, id(req), (req.body || {}).cantidades);
    res.json(await modelos.ficha(req.comercioId, id(req), { puedeVerCostos: tienePermiso(req, 'ver_costos') }));
  })
);
router.get('/modelos/:id/movimientos', ver, asyncHandler(async (req, res) => res.json(await stock.historialModelo(req.comercioId, id(req)))));
router.post('/modelos/:id/fotos', editar, subirFoto, asyncHandler(async (req, res) => res.status(201).json(await modelos.agregarFoto(req.comercioId, id(req), req.file))));
router.delete(
  '/modelos/:id/fotos/:fotoId',
  editar,
  asyncHandler(async (req, res) => {
    await modelos.borrarFoto(req.comercioId, id(req), id(req, 'fotoId'));
    res.status(204).end();
  })
);
router.put(
  '/modelos/:id/fotos/:fotoId/principal',
  editar,
  asyncHandler(async (req, res) => {
    await modelos.fotoPrincipal(req.comercioId, id(req), id(req, 'fotoId'));
    res.status(204).end();
  })
);

router.get('/variantes/codigo/:codigo', ver, asyncHandler(async (req, res) => res.json(await busqueda.porCodigo(req.comercioId, req.params.codigo))));

// --- Stock y ventas ------------------------------------------------------------------
router.post(
  '/stock/movimientos',
  exigirPermiso('ajustar_stock'),
  asyncHandler(async (req, res) => {
    const variante = await stock.movimientoManual(req.comercioId, req.usuario.id, req.body || {});
    res.status(201).json({ varianteId: variante.id, stock: variante.stock });
  })
);

router.post('/ventas', exigirPermiso('vender'), asyncHandler(async (req, res) => res.status(201).json(await ventas.crear(req.comercioId, req.usuario.id, req.body))));
router.get('/ventas', exigirPermiso('vender'), asyncHandler(async (req, res) => res.json(await ventas.ultimas(req.comercioId, req.query.limite))));

module.exports = router;
