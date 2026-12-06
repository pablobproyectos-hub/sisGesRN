const path = require('path');
const fs = require('fs');

// Carpeta para datos locales de esta instalación (secreto JWT en desarrollo
// y fotos cuando el almacenamiento es "local"). No se sube a git.
const DATA_DIR = path.join(__dirname, '..', '..', 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

module.exports = { DATA_DIR };
