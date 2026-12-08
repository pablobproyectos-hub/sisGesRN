const helmet = require('helmet');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const AppError = require('../utils/AppError');

/** Política HTTP de toda la app (adaptada de Fortius). */
const esProduccion = () => process.env.NODE_ENV === 'production';
const esTest = () => process.env.NODE_ENV === 'test';

// En producción, todo por HTTPS (el TLS termina en el proxy del hosting).
function forzarHttps(req, res, next) {
  if (!esProduccion() || req.secure) return next();
  if (req.method === 'GET' || req.method === 'HEAD') {
    return res.redirect(301, `https://${req.get('host')}${req.originalUrl}`);
  }
  return next(AppError.forbidden('Se requiere HTTPS', 'HTTPS_REQUERIDO'));
}

// Orígenes extra para las fotos (cuando estén en un almacenamiento externo).
const origenFotos = () => (process.env.FOTOS_URL_PUBLICA ? [new URL(process.env.FOTOS_URL_PUBLICA).origin] : []);

const cabecerasSeguridad = (req, res, next) =>
  helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        fontSrc: ["'self'", 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:', ...origenFotos()],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(esProduccion() ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    strictTransportSecurity: esProduccion() ? { maxAge: 31536000, includeSubDomains: true } : false,
    crossOriginEmbedderPolicy: false,
    // Las fotos se muestran desde el front de Vite (otro puerto) en desarrollo.
    crossOriginResourcePolicy: { policy: esProduccion() ? 'same-origin' : 'cross-origin' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })(req, res, next);

// CORS: lista blanca. En producción el front se sirve desde el mismo origen.
function origenesPermitidos() {
  const configurados = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o && o !== '*');
  if (configurados.length > 0) return configurados;
  return esProduccion() ? [] : null; // null = en desarrollo, cualquier origen (celular por IP local)
}

const corsRestringido = cors({
  origin(origin, callback) {
    if (!origin) return callback(null, true);
    const permitidos = origenesPermitidos();
    if (permitidos === null) return callback(null, true);
    return callback(null, permitidos.includes(origin));
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
});

function manejadorLimite(mensaje) {
  return (req, res) => res.status(429).json({ error: { mensaje, codigo: 'DEMASIADAS_PETICIONES' } });
}

const limiteGeneralApi = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 2000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: esTest,
  handler: manejadorLimite('Demasiadas peticiones. Esperá unos minutos.'),
});

// Login: estricto, contra adivinar contraseñas.
const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: esTest,
  handler: manejadorLimite('Demasiados intentos de ingreso. Esperá 15 minutos.'),
});

// Pedidos de la tienda (público): contra pedidos en masa que reservan todo el stock.
const limitePedidos = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: esTest,
  handler: manejadorLimite('Hiciste muchos pedidos seguidos. Esperá unos minutos.'),
});

module.exports = { forzarHttps, cabecerasSeguridad, corsRestringido, limiteGeneralApi, limiteLogin, limitePedidos };
