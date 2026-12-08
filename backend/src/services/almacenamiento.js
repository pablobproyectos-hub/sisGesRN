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
 *  - ALMACENAMIENTO=s3: servicio externo compatible con S3 (Cloudflare R2,
 *    AWS S3, Backblaze...). Variables: S3_ENDPOINT, S3_REGION, S3_BUCKET,
 *    S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY y FOTOS_URL_PUBLICA (la URL
 *    pública del bucket). Se firma a mano (AWS Signature V4), sin librerías.
 *    Las fotos guardadas en disco antes del cambio hay que copiarlas al bucket
 *    con la misma clave.
 */
const LIMITE_BYTES_FOTO = 6 * 1024 * 1024;
const LIMITE_BYTES_VIDEO = 25 * 1024 * 1024;
const FOTOS_DIR = path.join(DATA_DIR, process.env.NODE_ENV === 'test' ? 'fotos-test' : 'fotos');
const URL_BASE_LOCAL = '/fotos';

// Se reconoce el tipo por los primeros bytes del archivo, no por lo que diga el navegador.
function detectarTipo(buffer) {
  if (buffer.length > 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  if (buffer.length > 8 && buffer.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buffer.length > 12 && buffer.slice(0, 4).toString() === 'RIFF' && buffer.slice(8, 12).toString() === 'WEBP') return 'webp';
  if (buffer.length > 12 && buffer.slice(4, 8).toString() === 'ftyp') return 'mp4';
  if (buffer.length > 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return 'webm';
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

// --- Servicio externo compatible con S3 -------------------------------------------------
const sinBarraFinal = (texto) => (texto || '').replace(/\/+$/, '');
const SALTO = String.fromCharCode(10);

function configS3() {
  const c = {
    endpoint: sinBarraFinal(process.env.S3_ENDPOINT),
    region: process.env.S3_REGION || 'auto',
    bucket: process.env.S3_BUCKET,
    clave: process.env.S3_ACCESS_KEY_ID,
    secreto: process.env.S3_SECRET_ACCESS_KEY,
    publica: sinBarraFinal(process.env.FOTOS_URL_PUBLICA),
  };
  const faltan = ['endpoint', 'bucket', 'clave', 'secreto', 'publica'].filter((k) => !c[k]);
  if (faltan.length) throw new Error(`ALMACENAMIENTO=s3 necesita: S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY y FOTOS_URL_PUBLICA`);
  return c;
}

const hmac = (clave, texto) => crypto.createHmac('sha256', clave).update(texto).digest();
const sha256 = (datos) => crypto.createHash('sha256').update(datos).digest('hex');
const TIPOS_MIME = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm' };

/** Pedido firmado con AWS Signature V4 (path-style: endpoint/bucket/clave). */
async function pedidoS3(metodo, clave, cuerpo = Buffer.alloc(0), extra = {}) {
  const c = configS3();
  const url = new URL(`${c.endpoint}/${c.bucket}/${clave.split('/').map(encodeURIComponent).join('/')}`);
  const ahora = new Date().toISOString().replace(/[:-]|\.\d{3}/g, ''); // 20261206T153000Z
  const dia = ahora.slice(0, 8);
  const hashCuerpo = sha256(cuerpo);
  const cabeceras = { host: url.host, 'x-amz-content-sha256': hashCuerpo, 'x-amz-date': ahora, ...extra };
  const nombres = Object.keys(cabeceras).map((k) => k.toLowerCase()).sort();
  const canonica = [metodo, url.pathname, '', ...nombres.map((k) => `${k}:${String(cabeceras[k]).trim()}`), '', nombres.join(';'), hashCuerpo].join(SALTO);
  const alcance = `${dia}/${c.region}/s3/aws4_request`;
  const aFirmar = ['AWS4-HMAC-SHA256', ahora, alcance, sha256(canonica)].join(SALTO);
  const claveFirma = hmac(hmac(hmac(hmac(`AWS4${c.secreto}`, dia), c.region), 's3'), 'aws4_request');
  const firma = crypto.createHmac('sha256', claveFirma).update(aFirmar).digest('hex');
  const { host, ...resto } = cabeceras;
  const res = await fetch(url, {
    method: metodo,
    headers: { ...resto, authorization: `AWS4-HMAC-SHA256 Credential=${c.clave}/${alcance}, SignedHeaders=${nombres.join(';')}, Signature=${firma}` },
    body: metodo === 'PUT' ? cuerpo : undefined,
  });
  if (!res.ok && !(metodo === 'DELETE' && res.status === 404)) {
    throw new Error(`Almacenamiento externo: ${metodo} respondió ${res.status}`);
  }
}

const s3 = {
  async guardar(buffer, extension, comercioId) {
    const clave = `${comercioId}/${crypto.randomUUID()}.${extension}`;
    await pedidoS3('PUT', clave, buffer, { 'content-type': TIPOS_MIME[extension] || 'application/octet-stream', 'cache-control': 'public, max-age=31536000, immutable' });
    return clave;
  },
  url(clave) {
    return `${configS3().publica}/${clave}`;
  },
  async borrar(clave) {
    await pedidoS3('DELETE', clave);
  },
};

const MODO = process.env.NODE_ENV === 'test' ? 'local' : process.env.ALMACENAMIENTO || 'local';
if (!['local', 's3'].includes(MODO)) throw new Error(`ALMACENAMIENTO desconocido: ${MODO}`);
if (MODO === 's3') configS3(); // falla al arrancar si falta algo
const activo = MODO === 's3' ? s3 : local;

// Las fotos de ejemplo (datos de demo) se sirven desde el frontend y se guardan con clave "demo:...".
function urlDeClave(clave) {
  if (clave.startsWith('demo:')) return `/demo/${clave.slice(5)}`;
  return activo.url(clave);
}

module.exports = {
  LIMITE_BYTES_FOTO,
  LIMITE_BYTES_VIDEO,
  FOTOS_DIR,
  URL_BASE_LOCAL,
  detectarTipo,
  MODO,
  guardar: (...args) => activo.guardar(...args),
  url: urlDeClave,
  borrar: async (clave) => (clave.startsWith('demo:') ? undefined : activo.borrar(clave)),
  pedidoS3,
};
