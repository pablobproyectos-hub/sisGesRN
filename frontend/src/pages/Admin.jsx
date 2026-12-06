import { useEffect, useState } from 'react';
import { fechaHora } from '../lib/formato';
import { Aviso, Hoja } from '../components/Comunes';

/**
 * Panel del dueño del sistema: alta de comercios, módulos (tienda online),
 * suspender y nueva contraseña para el administrador de un comercio.
 * Usa su propio token (no se mezcla con la sesión de un comercio).
 */
const CLAVE = 'sisges_admin';
const token = () => sessionStorage.getItem(CLAVE);

async function pedir(ruta, { metodo = 'GET', datos } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token()) headers.Authorization = `Bearer ${token()}`;
  let res;
  try {
    res = await fetch(`/api/admin${ruta}`, { method: metodo, headers, body: datos ? JSON.stringify(datos) : undefined });
  } catch {
    throw new Error('No hay conexión con el servidor');
  }
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    const e = new Error(json?.error?.mensaje || 'Error inesperado');
    e.status = res.status;
    throw e;
  }
  return json;
}

export default function Admin() {
  const [logueado, setLogueado] = useState(Boolean(token()));
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [nuevo, setNuevo] = useState(false);
  const [clave, setClave] = useState(null);
  const [aviso, setAviso] = useState(null);

  const cargar = () =>
    pedir('/comercios')
      .then(setDatos)
      .catch((e) => {
        if (e.status === 401) {
          sessionStorage.removeItem(CLAVE);
          setLogueado(false);
        } else setError(e.status === 404 ? 'El panel no está activado en este servidor (faltan ADMIN_EMAIL y ADMIN_PASSWORD_HASH).' : e.message);
      });
  useEffect(() => {
    document.title = 'Panel de administración';
    if (logueado) cargar();
  }, [logueado]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!logueado) return <LoginAdmin onListo={() => setLogueado(true)} />;

  const accion = async (fn, texto) => {
    setError(null);
    try {
      await fn();
      setAviso(texto);
      cargar();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <div>
      <header className="barra">
        <div className="barra__fila">
          <div className="barra__titulo">Panel de administración</div>
          <button
            type="button"
            className="btn btn--chico"
            onClick={() => {
              sessionStorage.removeItem(CLAVE);
              setLogueado(false);
            }}
          >
            Salir
          </button>
        </div>
      </header>
      <main className="contenido" style={{ paddingTop: 14, paddingBottom: 40 }}>
        <button type="button" className="btn btn--acento btn--ancho" onClick={() => setNuevo(true)}>
          Nuevo comercio
        </button>
        <Aviso>{error}</Aviso>
        {aviso && <Aviso tipo="ok">{aviso}</Aviso>}
        {!datos && !error && <div className="cargando">Cargando…</div>}
        {datos?.comercios.map((c) => (
          <section key={c.id} className="tarjeta seccion">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 style={{ flex: 1 }}>{c.nombre}</h2>
              <span className={`badge ${c.estado === 'activo' ? 'badge--ok' : 'badge--error'}`}>{c.estado}</span>
            </div>
            <div className="muy-tenue">
              <a href={`/c/${c.slug}`} target="_blank" rel="noreferrer" className="codigo">
                /c/{c.slug}
              </a>
              {c.rubro && ` · ${c.rubro}`} · alta {fechaHora(c.createdAt)}
            </div>
            <div className="tenue" style={{ fontSize: '0.92rem', marginTop: 6 }}>
              {c.usuarios} usuarios · {c.modelos} productos · {c.unidades} prendas · {c.ventas30} ventas en 30 días
              {c.ultimoIngreso && ` · último ingreso ${fechaHora(c.ultimoIngreso)}`}
            </div>
            {datos.funcionalidades.map((f) => (
              <label key={f.clave} className="interruptor">
                <span>
                  {f.nombre}
                  <span className="muy-tenue" style={{ display: 'block' }}>
                    {f.descripcion}
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(c.funcionalidades[f.clave])}
                  onChange={(e) =>
                    accion(
                      () => pedir(`/comercios/${c.id}/funcionalidades/${f.clave}`, { metodo: 'PUT', datos: { habilitada: e.target.checked } }),
                      `${f.nombre} ${e.target.checked ? 'prendida' : 'apagada'} en ${c.nombre}`
                    )
                  }
                />
              </label>
            ))}
            <div className="botonera">
              <button type="button" className="btn btn--chico" onClick={() => setClave(c)}>
                Nueva contraseña del admin
              </button>
              <button
                type="button"
                className={`btn btn--chico${c.estado === 'activo' ? ' btn--peligro' : ''}`}
                onClick={() =>
                  window.confirm(c.estado === 'activo' ? `¿Suspender ${c.nombre}? Nadie va a poder entrar.` : `¿Reactivar ${c.nombre}?`) &&
                  accion(() => pedir(`/comercios/${c.id}/estado`, { metodo: 'PUT', datos: { estado: c.estado === 'activo' ? 'suspendido' : 'activo' } }), 'Estado cambiado')
                }
              >
                {c.estado === 'activo' ? 'Suspender' : 'Reactivar'}
              </button>
            </div>
          </section>
        ))}
      </main>
      {nuevo && (
        <NuevoComercio
          onCerrar={() => setNuevo(false)}
          onListo={(r) => {
            setNuevo(false);
            setAviso(`Comercio creado: entra por /c/${r.slug}`);
            cargar();
          }}
        />
      )}
      {clave && (
        <HojaClave
          comercio={clave}
          onCerrar={() => setClave(null)}
          onListo={(email) => {
            setClave(null);
            setAviso(`Contraseña cambiada para ${email}`);
          }}
        />
      )}
    </div>
  );
}

function LoginAdmin({ onListo }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  return (
    <main className="login">
      <form
        className="login__caja"
        onSubmit={async (e) => {
          e.preventDefault();
          setEnviando(true);
          setError(null);
          try {
            const r = await pedir('/login', { metodo: 'POST', datos: { email, password } });
            sessionStorage.setItem(CLAVE, r.token);
            onListo();
          } catch (err) {
            setError(err.status === 404 ? 'El panel no está activado en este servidor.' : err.message);
            setEnviando(false);
          }
        }}
      >
        <h1 style={{ marginBottom: 16 }}>Panel de administración</h1>
        <label className="campo">
          <span>Email</span>
          <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="campo">
          <span>Contraseña</span>
          <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--primario btn--ancho btn--grande" disabled={enviando}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </main>
  );
}

function NuevoComercio({ onCerrar, onListo }) {
  const [d, setD] = useState({ nombre: '', slug: '', rubro: 'Indumentaria', atributo1Nombre: 'Talle', atributo2Nombre: 'Color', adminNombre: '', adminEmail: '', adminPassword: '' });
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const campo = (k, etiqueta, props = {}) => (
    <label className="campo">
      <span>{etiqueta}</span>
      <input className="input" value={d[k]} onChange={(e) => setD({ ...d, [k]: e.target.value })} {...props} />
    </label>
  );
  const sugerirSlug = (nombre) =>
    nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  return (
    <Hoja titulo="Nuevo comercio" onCerrar={onCerrar} bloqueada={guardando}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setGuardando(true);
          setError(null);
          try {
            const r = await pedir('/comercios', {
              metodo: 'POST',
              datos: {
                nombre: d.nombre,
                slug: d.slug,
                rubro: d.rubro,
                atributo1Nombre: d.atributo1Nombre,
                atributo2Nombre: d.atributo2Nombre,
                admin: { nombre: d.adminNombre, email: d.adminEmail, password: d.adminPassword },
              },
            });
            onListo(r);
          } catch (err) {
            setError(err.message);
            setGuardando(false);
          }
        }}
      >
        <label className="campo">
          <span>Nombre del comercio</span>
          <input className="input" value={d.nombre} required onChange={(e) => setD({ ...d, nombre: e.target.value, slug: d.slug === sugerirSlug(d.nombre) ? sugerirSlug(e.target.value) : d.slug })} />
        </label>
        {campo('slug', 'Dirección (/c/…): minúsculas, números y guiones', { required: true, pattern: '[a-z0-9]+(-[a-z0-9]+)*' })}
        {campo('rubro', 'Rubro')}
        <div style={{ display: 'flex', gap: 8 }}>
          {campo('atributo1Nombre', 'Atributo 1 (ej. Talle)')}
          {campo('atributo2Nombre', 'Atributo 2 (ej. Color)')}
        </div>
        <p className="muy-tenue" style={{ marginTop: -6 }}>Dejalos vacíos si el rubro no maneja talles ni colores.</p>
        {campo('adminNombre', 'Nombre de quien administra', { required: true })}
        {campo('adminEmail', 'Su email', { type: 'email', required: true })}
        {campo('adminPassword', 'Contraseña inicial (8 o más caracteres)', { type: 'text', minLength: 8, required: true, autoComplete: 'new-password' })}
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--acento btn--ancho btn--grande" disabled={guardando}>
          {guardando ? 'Creando…' : 'Crear comercio'}
        </button>
      </form>
    </Hoja>
  );
}

function HojaClave({ comercio, onCerrar, onListo }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  return (
    <Hoja titulo={`Nueva contraseña · ${comercio.nombre}`} onCerrar={onCerrar}>
      <p className="tenue" style={{ marginTop: 0 }}>Se cambia la del primer administrador. Pasásela por un medio seguro y pedile que no la comparta.</p>
      <input className="input" type="text" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="8 o más caracteres" autoComplete="new-password" />
      <Aviso>{error}</Aviso>
      <button
        type="button"
        className="btn btn--primario btn--ancho"
        style={{ marginTop: 12 }}
        disabled={password.length < 8}
        onClick={async () => {
          try {
            const r = await pedir(`/comercios/${comercio.id}/clave-admin`, { metodo: 'POST', datos: { password } });
            onListo(r.email);
          } catch (e) {
            setError(e.message);
          }
        }}
      >
        Cambiar contraseña
      </button>
    </Hoja>
  );
}
