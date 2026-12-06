const path = require('path');
const fs = require('fs');
const express = require('express');
const compression = require('compression');
const { forzarHttps, cabecerasSeguridad, corsRestringido, limiteGeneralApi } = require('./config/seguridad');
const publicoRoutes = require('./routes/publico.routes');
const appRoutes = require('./routes/app.routes');
const adminRoutes = require('./routes/admin.routes');
const manejadorErrores = require('./middlewares/errores');
const AppError = require('./utils/AppError');
const { FOTOS_DIR, URL_BASE_LOCAL } = require('./services/almacenamiento');

const app = express();

// Detrás del proxy del hosting en producción: confiar en un salto de X-Forwarded-*.
const saltosProxy = process.env.TRUST_PROXY !== undefined ? Number(process.env.TRUST_PROXY) : process.env.NODE_ENV === 'production' ? 1 : 0;
app.set('trust proxy', saltosProxy);
app.disable('x-powered-by');

app.use(forzarHttps);
app.use(cabecerasSeguridad);
app.use(compression());
app.use('/api', corsRestringido);
app.use('/api', limiteGeneralApi);
app.use(express.json({ limit: '200kb' }));

app.get('/api/health', (req, res) => res.json({ estado: 'ok' }));
app.use('/api/c/:slug', publicoRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', appRoutes);
app.use('/api', (req, res, next) => next(AppError.notFound(`Ruta de API no encontrada: ${req.method} ${req.originalUrl}`, 'RUTA_NO_ENCONTRADA')));

// Fotos guardadas en disco (almacenamiento "local").
app.use(
  URL_BASE_LOCAL,
  express.static(FOTOS_DIR, {
    dotfiles: 'deny',
    index: false,
    maxAge: '30d',
    immutable: true,
    setHeaders(res) {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
    },
  })
);

// Frontend compilado (vite build deja todo en backend/public).
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const INDEX_HTML = path.join(PUBLIC_DIR, 'index.html');
if (fs.existsSync(INDEX_HTML)) {
  app.use(express.static(PUBLIC_DIR, { index: false }));
  // Express 5: comodín con nombre. Cualquier ruta que no sea API ni archivo devuelve la app.
  app.get('/{*ruta}', (req, res) => res.sendFile(INDEX_HTML));
}

app.use(manejadorErrores);

module.exports = app;
