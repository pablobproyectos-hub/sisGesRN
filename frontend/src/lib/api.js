// Cliente de la API. En desarrollo Vite redirige /api al backend (mismo origen).
const CLAVE_TOKEN = 'sisges_token';
const CLAVE_SLUG = 'sisges_slug';

export const almacen = {
  token: () => leer(CLAVE_TOKEN),
  slug: () => leer(CLAVE_SLUG),
  guardar(token, slug) {
    escribir(CLAVE_TOKEN, token);
    escribir(CLAVE_SLUG, slug);
  },
  borrarToken: () => escribir(CLAVE_TOKEN, null),
};

function leer(clave) {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function escribir(clave, valor) {
  try {
    if (valor === null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, valor);
  } catch {
    /* sin almacenamiento: la sesión dura lo que la pestaña */
  }
}

export class ErrorApi extends Error {
  constructor(mensaje, status, codigo) {
    super(mensaje);
    this.status = status;
    this.codigo = codigo;
  }
}

// Se avisa a la app cuando la sesión venció, para mandar al login.
let alVencerSesion = () => {};
export function onSesionVencida(fn) {
  alVencerSesion = fn;
}

export async function api(ruta, { metodo = 'GET', datos, query, archivo, campos } = {}) {
  let url = `/api${ruta}`;
  if (query) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0)) continue;
      params.set(k, Array.isArray(v) ? v.join(',') : String(v));
    }
    const qs = params.toString();
    if (qs) url += `?${qs}`;
  }
  const headers = {};
  const token = almacen.token();
  if (token) headers.Authorization = `Bearer ${token}`;
  let body;
  if (archivo) {
    body = new FormData();
    // Los campos van antes del archivo para que el servidor los lea.
    for (const [k, v] of Object.entries(campos || {})) if (v !== null && v !== undefined && v !== '') body.append(k, String(v));
    body.append('foto', archivo, archivo.name || 'foto.jpg');
  } else if (datos !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(datos);
  }

  const control = new AbortController();
  const corte = setTimeout(() => control.abort(), archivo ? 120000 : 20000);
  let res;
  try {
    res = await fetch(url, { method: metodo, headers, body, signal: control.signal });
  } catch {
    throw new ErrorApi('No hay conexión con el servidor. Revisá internet y probá de nuevo.', 0, 'SIN_CONEXION');
  } finally {
    clearTimeout(corte);
  }
  if (res.status === 204) return null;
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const codigo = json?.error?.codigo;
    if (res.status === 401 && (codigo === 'TOKEN_INVALIDO' || codigo === 'TOKEN_FALTANTE')) alVencerSesion();
    throw new ErrorApi(json?.error?.mensaje || 'Ocurrió un error inesperado', res.status, codigo);
  }
  return json;
}
