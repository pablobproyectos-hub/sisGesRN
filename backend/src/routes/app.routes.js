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
const pedidos = require('../services/pedidos.service');
const caja = require('../services/caja.service');
const compras = require('../services/compras.service');
const clientes = require('../services/clientes.service');
const estadisticas = require('../services/estadisticas.service');
const comercios = require('../services/comercios.service');
const usuarios = require('../services/usuarios.service');
const { LIMITE_BYTES_VIDEO } = require('../services/almacenamiento');

/**
 * Rutas con sesión. El comercio sale SIEMPRE del token (req.comercioId),
 * nunca de algo que mande el navegador.
 */
const router = express.Router();
router.use(autenticar);

const subirFoto = multer({ storage: multer.memoryStorage(), limits: { fileSize: LIMITE_BYTES_VIDEO, files: 1 } }).single('foto');
const id = (req, nombre = 'id') => idEntero(req.params[nombre]);

// --- Sesión -----------------------------------------------------------------------
router.get(
  '/sesion',
  asyncHandler(async (req, res) => {
    const comercio = await Comercio.findByPk(req.comercioId);
    res.json({
      usuario: {
        id: req.usuario.id,
        nombre: req.usuario.nombre,
        rol: req.usuario.rol.nombre,
        esAdmin: Boolean(req.usuario.rol.esAdmin),
        topeDescuento: req.usuario.rol.topeDescuento == null ? null : Number(req.usuario.rol.topeDescuento),
        permisos: req.usuario.permisos,
      },
      comercio: { nombre: comercio.nombre, slug: comercio.slug, whatsapp: comercio.whatsapp },
      funcionalidades: await funcionalidades.mapaHabilitadas(req.comercioId),
    });
  })
);

// --- Configuración del catálogo ------------------------------------------------------
router.get('/catalogo', exigirPermiso('ver_productos'), asyncHandler(async (req, res) => res.json(await catalogo.obtenerConfig(req.comercioId))));

const config = exigirPermiso('configurar_catalogo');
router.get('/catalogo/plantillas', config, asyncHandler(async (req, res) => res.json(catalogo.listarPlantillas())));
router.post('/catalogo/plantillas/:clave', config, asyncHandler(async (req, res) => res.status(201).json(await catalogo.crearDesdePlantilla(req.comercioId, req.params.clave))));
router.post('/catalogo/tipos/:id/duplicar', config, asyncHandler(async (req, res) => res.status(201).json(await catalogo.duplicarTipo(req.comercioId, id(req), (req.body || {}).nombre))));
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
router.post(
  '/modelos/precios',
  exigirPermiso('cambiar_precios'),
  asyncHandler(async (req, res) => res.json(await modelos.cambiarPrecios(req.comercioId, req.usuario.id, req.body || {})))
);
router.get('/modelos/:id/precios', ver, asyncHandler(async (req, res) => res.json(await modelos.historialPrecios(req.comercioId, id(req)))));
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
    await modelos.editar(req.comercioId, id(req), req.body || {}, req.usuario.permisos, req.usuario.id);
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
router.post('/modelos/:id/fotos', editar, subirFoto, asyncHandler(async (req, res) => res.status(201).json(await modelos.agregarFoto(req.comercioId, id(req), req.file, (req.body || {}).colorId))));
router.put(
  '/modelos/:id/fotos/:fotoId/color',
  editar,
  asyncHandler(async (req, res) => {
    await modelos.colorDeFoto(req.comercioId, id(req), id(req, 'fotoId'), (req.body || {}).colorId);
    res.status(204).end();
  })
);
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

const vender = exigirPermiso('vender');
router.post('/ventas', vender, asyncHandler(async (req, res) => res.status(201).json(await ventas.crear(req.comercioId, req.usuario, req.body || {}))));
// Pedidos de la tienda online.
router.get('/pedidos/resumen', vender, asyncHandler(async (req, res) => res.json(await pedidos.resumen(req.comercioId))));
router.get('/pedidos', vender, asyncHandler(async (req, res) => res.json(await pedidos.listar(req.comercioId, req.query))));
router.post('/pedidos/:numero/pagado', vender, asyncHandler(async (req, res) => { await pedidos.marcarPagado(req.comercioId, req.usuario.id, id(req, 'numero'), req.body || {}); res.json(await pedidos.listar(req.comercioId)); }));
router.post('/pedidos/:numero/entregado', vender, asyncHandler(async (req, res) => { await pedidos.marcarEntregado(req.comercioId, id(req, 'numero')); res.json(await pedidos.listar(req.comercioId)); }));
router.post('/pedidos/:numero/cancelar', vender, asyncHandler(async (req, res) => { await pedidos.cancelar(req.comercioId, req.usuario.id, id(req, 'numero')); res.json(await pedidos.listar(req.comercioId)); }));
router.get('/ventas', vender, asyncHandler(async (req, res) => res.json(await ventas.ultimas(req.comercioId, req.query.limite))));
router.get('/ventas/:id', vender, asyncHandler(async (req, res) => res.json(await ventas.detalle(req.comercioId, id(req)))));
router.post(
  '/ventas/:id/anular',
  exigirPermiso('anular_ventas'),
  asyncHandler(async (req, res) => res.json(await ventas.anular(req.comercioId, req.usuario.id, id(req), (req.body || {}).motivo)))
);
router.get('/medios-pago', vender, asyncHandler(async (req, res) => res.json(await caja.medios(req.comercioId, { soloActivos: req.query.todos !== '1' }))));
router.get('/cuentas-destino', vender, asyncHandler(async (req, res) => res.json(await caja.cuentas(req.comercioId, { soloActivas: req.query.todas !== '1' }))));

// --- Clientes y cuentas corrientes --------------------------------------------------------
// Buscar y dar de alta un cliente se puede al vender; la ficha, cobros y ajustes piden su permiso.
const cuentasCorrientes = exigirPermiso('cuentas_corrientes');
router.get('/clientes', vender, asyncHandler(async (req, res) => res.json(await clientes.listar(req.comercioId, req.query))));
router.post('/clientes', vender, asyncHandler(async (req, res) => res.status(201).json(await clientes.guardar(req.comercioId, null, req.body || {}))));
router.get('/clientes/:id', cuentasCorrientes, asyncHandler(async (req, res) => res.json(await clientes.ficha(req.comercioId, id(req)))));
router.get('/clientes/:id/estado-cuenta', cuentasCorrientes, asyncHandler(async (req, res) => res.json(await clientes.estadoCuenta(req.comercioId, id(req)))));
router.put('/clientes/:id', cuentasCorrientes, asyncHandler(async (req, res) => res.json(await clientes.guardar(req.comercioId, id(req), req.body || {}))));
router.post('/clientes/:id/pagos', cuentasCorrientes, asyncHandler(async (req, res) => res.status(201).json(await clientes.registrarPago(req.comercioId, req.usuario.id, id(req), req.body || {}))));
router.post('/clientes/:id/prendas', cuentasCorrientes, asyncHandler(async (req, res) => res.status(201).json(await clientes.cargarPrenda(req.comercioId, req.usuario.id, id(req), req.body || {}))));
router.post('/clientes/:id/ajustes', cuentasCorrientes, asyncHandler(async (req, res) => res.status(201).json(await clientes.ajustar(req.comercioId, req.usuario.id, id(req), req.body || {}))));

// --- Caja --------------------------------------------------------------------------------
const manejarCaja = exigirPermiso('manejar_caja');
router.get('/caja', vender, asyncHandler(async (req, res) => res.json(await caja.estado(req.comercioId))));
router.post('/caja/abrir', manejarCaja, asyncHandler(async (req, res) => {
  await caja.abrir(req.comercioId, req.usuario.id, req.body || {});
  res.status(201).json(await caja.estado(req.comercioId));
}));
router.post('/caja/movimientos', manejarCaja, asyncHandler(async (req, res) => {
  await caja.movimiento(req.comercioId, req.usuario.id, req.body || {});
  res.status(201).json(await caja.estado(req.comercioId));
}));
router.post('/caja/cerrar', manejarCaja, asyncHandler(async (req, res) => res.json(await caja.cerrar(req.comercioId, req.usuario.id, req.body || {}))));
router.get('/caja/historial', manejarCaja, asyncHandler(async (req, res) => res.json(await caja.historial(req.comercioId))));

// --- Compras y proveedores ---------------------------------------------------------------
const comprar = exigirPermiso('registrar_compras');
router.get('/proveedores', comprar, asyncHandler(async (req, res) => res.json(await compras.proveedores(req.comercioId))));
router.get('/proveedores/saldos', comprar, asyncHandler(async (req, res) => res.json(await compras.saldos(req.comercioId))));
router.post('/proveedores/:id/pagos', comprar, asyncHandler(async (req, res) => { await compras.pagarProveedor(req.comercioId, req.usuario.id, req.params.id === '0' ? null : id(req), req.body || {}); res.json(await compras.saldos(req.comercioId)); }));
router.post('/proveedores', comprar, asyncHandler(async (req, res) => res.status(201).json(await compras.guardarProveedor(req.comercioId, null, req.body || {}))));
router.put('/proveedores/:id', comprar, asyncHandler(async (req, res) => res.json(await compras.guardarProveedor(req.comercioId, id(req), req.body || {}))));
router.get('/compras', comprar, asyncHandler(async (req, res) => res.json(await compras.listar(req.comercioId))));
router.post('/compras', comprar, exigirPermiso('ajustar_stock'), asyncHandler(async (req, res) => res.status(201).json(await compras.crear(req.comercioId, req.usuario.id, req.body || {}))));
router.get('/compras/:id', comprar, asyncHandler(async (req, res) => res.json(await compras.detalle(req.comercioId, id(req)))));
router.post('/compras/:id/pagos', comprar, asyncHandler(async (req, res) => res.json(await compras.pagar(req.comercioId, req.usuario.id, id(req), req.body || {}))));

// --- Estadísticas y cierres --------------------------------------------------------------
const verEstadisticas = exigirPermiso('ver_estadisticas');
const costos = (req) => ({ puedeVerCostos: tienePermiso(req, 'ver_costos') });
router.get('/estadisticas', verEstadisticas, asyncHandler(async (req, res) => res.json(await estadisticas.calcular(req.comercioId, req.query.desde, req.query.hasta, { ...costos(req), compararDesde: req.query.compararDesde, compararHasta: req.query.compararHasta }))));
// Resumen del día para el inicio: cada parte solo si tiene permiso para verla.
router.get('/hoy', asyncHandler(async (req, res) => {
  const [ventasHoy, estadoCaja] = await Promise.all([
    tienePermiso(req, 'ver_estadisticas') ? estadisticas.delDia(req.comercioId) : null,
    tienePermiso(req, 'vender') ? caja.estado(req.comercioId) : null,
  ]);
  res.json({
    ventas: ventasHoy,
    caja: estadoCaja && {
      abierta: estadoCaja.abierta,
      abiertaEn: estadoCaja.abiertaEn || null,
      efectivoEsperado: estadoCaja.efectivoEsperado ?? null,
      arrancaCon: estadoCaja.arrancaCon ?? null,
    },
  });
}));
router.get('/estadisticas/stock', verEstadisticas, asyncHandler(async (req, res) => res.json(await estadisticas.stock(req.comercioId, costos(req)))));
router.get('/cierres', verEstadisticas, asyncHandler(async (req, res) => res.json(await estadisticas.cierres(req.comercioId, costos(req)))));
router.post('/cierres', verEstadisticas, asyncHandler(async (req, res) => res.status(201).json(await estadisticas.generarCierre(req.comercioId, req.usuario.id, req.body || {}))));

// --- Datos del comercio y formas de pago -------------------------------------------------
const configurarComercio = exigirPermiso('configurar_comercio');
router.get('/comercio', vender, asyncHandler(async (req, res) => res.json(await comercios.datos(req.comercioId))));
router.put('/comercio', configurarComercio, asyncHandler(async (req, res) => res.json(await comercios.guardarDatos(req.comercioId, req.body || {}))));
router.post('/medios-pago', configurarComercio, asyncHandler(async (req, res) => res.status(201).json(await caja.guardarMedio(req.comercioId, null, req.body || {}))));
router.put('/medios-pago/:id', configurarComercio, asyncHandler(async (req, res) => res.json(await caja.guardarMedio(req.comercioId, id(req), req.body || {}))));
router.post('/cuentas-destino', configurarComercio, asyncHandler(async (req, res) => res.status(201).json(await caja.guardarCuenta(req.comercioId, null, req.body || {}))));
router.put('/cuentas-destino/:id', configurarComercio, asyncHandler(async (req, res) => res.json(await caja.guardarCuenta(req.comercioId, id(req), req.body || {}))));

// --- Usuarios y roles --------------------------------------------------------------------
const gestionarUsuarios = exigirPermiso('gestionar_usuarios');
router.get('/usuarios', gestionarUsuarios, asyncHandler(async (req, res) => res.json(await usuarios.listar(req.comercioId))));
router.post('/usuarios', gestionarUsuarios, asyncHandler(async (req, res) => res.status(201).json(await usuarios.crear(req.comercioId, req.body || {}))));
router.put('/usuarios/:id', gestionarUsuarios, asyncHandler(async (req, res) => res.json(await usuarios.editar(req.comercioId, req.usuario.id, id(req), req.body || {}))));
router.post('/usuarios/:id/clave', gestionarUsuarios, asyncHandler(async (req, res) => res.json(await usuarios.cambiarClave(req.comercioId, id(req), (req.body || {}).password))));
router.get('/roles', gestionarUsuarios, asyncHandler(async (req, res) => res.json(await usuarios.roles(req.comercioId))));
router.post('/roles', gestionarUsuarios, asyncHandler(async (req, res) => res.status(201).json(await usuarios.guardarRol(req.comercioId, null, req.body || {}))));
router.put('/roles/:id', gestionarUsuarios, asyncHandler(async (req, res) => res.json(await usuarios.guardarRol(req.comercioId, id(req), req.body || {}))));
router.delete('/roles/:id', gestionarUsuarios, asyncHandler(async (req, res) => {
  await usuarios.borrarRol(req.comercioId, id(req));
  res.status(204).end();
}));

module.exports = router;
