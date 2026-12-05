const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DATA_DIR } = require('../config/rutas');

/**
 * Dónde se guardan las fotos. Todo el resto del código usa SOLO estas
 * funciones (guardar, url, borrar), así que cambiar de disco a un
 * servicio externo no toca nada más.
 *
 *  - ALMACENAMIENTO=local (por defecto, desarrollo): carpeta data/fotos,
 *    servida por el backend en /fotos.
 *  - En producción va un servicio externo (Cloudflare R2, S3 o similar):
 *    se agrega acá un adaptador con las mismas tres funciones y se define
 *    FOTOS_URL_PUBLICA. Queda pendiente para cuando se publique.
 */
const LIMITE_BYTES_FOTO = 6 * 1024 * 1024;
const FOTOS_DIR = path.join(DATA_DIR, process.env.NODE_ENV === 'test' ? 'fotos-test' : 'fotos');
const URL_BASE_LOCAL = '/fotos';

// Se reconoce el tipo por los primeros bytes del archivo, no por lo que diga el navegador.
function detectarTipo(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length > 8 && buffer.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length > 12 && buffer.slice(0, 4).toString() === 'RIFF' && buffer.slice(8, 12).toString() === 'WEBP') return 'webp';
  return null;
}

const local = {
  async guardar(buffer, extension, comercioId) {
    const carpeta = path.join(FOTOS_DIR, comercioId);
    await fs.promises.mkdir(carpeta, { recursive: true });
    const nombre = `${crypto.randomUUID()}.${extension}`;
    await fs.promises.writeFile(path.join(carpeta, nombre), buffer);
    return `${comercioId}/${nombre}`;
  },
  url(clave) {
    return `${URL_BASE_LOCAL}/${clave}`;
  },
  async borrar(clave) {
    const ruta = path.join(FOTOS_DIR, clave);
    if (!ruta.startsWith(FOTOS_DIR)) return;
    await fs.promises.rm(ruta, { force: true });
  },
};

// Las fotos de ejemplo (datos de demo) se sirven desde el frontend y se guardan con clave "demo:...".
function urlDeClave(clave) {
  if (clave.startsWith('demo:')) return `/demo/${clave.slice(5)}`;
  return local.url(clave);
}

module.exports = {
  LIMITE_BYTES_FOTO,
  FOTOS_DIR,
  URL_BASE_LOCAL,
  detectarTipo,
  guardar: local.guardar,
  url: urlDeClave,
  borrar: async (clave) => (clave.startsWith('demo:') ? undefined : local.borrar(clave)),
};
