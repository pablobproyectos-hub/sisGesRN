import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { Chip, EstadoVacio, Hoja } from '../components/Comunes';
import { IconoAtras, IconoBuscar, IconoCarrito, IconoCerrar } from '../components/Iconos';
import { useBolsa } from '../lib/bolsa';
import Logo, { PieMarca } from '../components/Logo';

/**
 * Tienda online (catálogo público): lo que ve un cliente. Solo productos con
 * stock, sin datos internos. Se consulta por WhatsApp.
 */
export function useTienda(slug) {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api(`/c/${slug}/tienda`)
      .then((i) => {
        setInfo(i);
        document.title = i.comercio.nombre;
      })
      .catch((e) => setError(e.status === 403 ? 'Este local todavía no tiene la tienda online abierta.' : e.message));
  }, [slug]);
  return { info, error };
}

export const linkWhatsapp = (numero, texto) => `https://wa.me/${String(numero).replace(/\D/g, '')}?text=${encodeURIComponent(texto)}`;

/** Botón del carrito: el contador suma cuando la rosa llega (no antes). */
export function BolsaBoton({ slug, flotante = false }) {
  const { cantidad } = useBolsa();
  const [mostrada, setMostrada] = useState(cantidad);
  const previa = useRef(cantidad);
  useEffect(() => {
    if (cantidad > previa.current) {
      const aLlegada = () => setMostrada(cantidad);
      window.addEventListener('rn-rosa-llego', aLlegada, { once: true });
      const seguro = setTimeout(aLlegada, 2200);
      previa.current = cantidad;
      return () => { window.removeEventListener('rn-rosa-llego', aLlegada); clearTimeout(seguro); };
    }
    previa.current = cantidad;
    setMostrada(cantidad);
    return undefined;
  }, [cantidad]);
  return (
    <Link className="icono-btn bolsa-btn" to={`/carrito`} aria-label={`Carrito, ${mostrada} ${mostrada === 1 ? 'prenda' : 'prendas'}`} {...(flotante ? { 'data-bolsa-flotante': true } : { 'data-bolsa': true })}>
      <IconoCarrito />
      {mostrada > 0 && <span className="bolsa-btn__cuenta num" key={mostrada}>{mostrada}</span>}
    </Link>
  );
}

/**
 * Barra que baja desde arriba solo mientras la rosa viaja al carrito, cuando la barra
 * de siempre quedó fuera de la pantalla (celular, después de bajar). Al llegar, se va.
 */
function BarraTemporal({ comercio, slug }) {
  const [visible, setVisible] = useState(false);
  const enVuelo = useRef(0);
  const reloj = useRef(null);
  useEffect(() => {
    const sale = () => { enVuelo.current = Math.max(0, enVuelo.current - 1); if (!enVuelo.current) { clearTimeout(reloj.current); reloj.current = setTimeout(() => setVisible(false), 1100); } };
    const alLanzar = () => {
      const fija = document.querySelector('[data-bolsa]');
      const r = fija && fija.getBoundingClientRect();
      if (r && r.width > 0 && r.bottom > 0 && r.top < window.innerHeight) return; // la barra de siempre se ve
      enVuelo.current += 1;
      clearTimeout(reloj.current);
      setVisible(true);
    };
    window.addEventListener('rn-rosa', alLanzar);
    window.addEventListener('rn-rosa-llego', sale);
    return () => { window.removeEventListener('rn-rosa', alLanzar); window.removeEventListener('rn-rosa-llego', sale); clearTimeout(reloj.current); };
  }, []);
  return (
    <div className={`barra-temporal${visible ? ' barra-temporal--visible' : ''}`} aria-hidden={!visible}>
      <div className="barra__fila">
        <Logo invertido className="marca-barra" />
        <div className="barra__titulo">{comercio?.nombre || ' '}</div>
        <BolsaBoton slug={slug} flotante />
      </div>
    </div>
  );
}

export function Encabezado({ comercio, slug, atras }) {
  return (
    <>
    <BarraTemporal comercio={comercio} slug={slug} />
    <header className="barra">
      <div className="barra__fila">
        {atras && (
          <Link className="icono-btn" to={`/`} aria-label="Volver al catálogo">
            <IconoAtras />
          </Link>
        )}
        <Logo invertido className="marca-barra" />
        <div className="barra__titulo">{comercio?.nombre || ' '}</div>
        <BolsaBoton slug={slug} />
      </div>
    </header>
    </>
  );
}

export function Tienda() {
  const { slug } = useParams();
  const { info, error } = useTienda(slug);
  const [params, setParams] = useSearchParams();
  const [datos, setDatos] = useState(null);
  const [texto, setTexto] = useState(params.get('q') || '');
  const filtros = useMemo(
    () => ({
      q: params.get('q') || '',
      tipos: (params.get('tipos') || '').split(',').filter(Boolean).map(Number),
      v1: (params.get('v1') || '').split(',').filter(Boolean).map(Number),
      v2: (params.get('v2') || '').split(',').filter(Boolean).map(Number),
    }),
    [params]
  );

  // Al escribir, el catálogo se va filtrando solo (espera un momento entre letras).
  useEffect(() => {
    const limpio = texto.trim();
    if (limpio === (params.get('q') || '')) return undefined;
    const t = setTimeout(() => {
      const nuevos = new URLSearchParams(params);
      if (limpio) nuevos.set('q', limpio);
      else nuevos.delete('q');
      setParams(nuevos, { replace: true });
    }, 250);
    return () => clearTimeout(t);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!info) return;
    api(`/c/${slug}/tienda/productos`, { query: filtros }).then(setDatos).catch(() => {});
  }, [info, slug, filtros]);

  const alternar = (clave, id) => {
    const nuevos = new URLSearchParams(params);
    const lista = filtros[clave].includes(id) ? filtros[clave].filter((x) => x !== id) : [...filtros[clave], id];
    if (lista.length) nuevos.set(clave, lista.join(','));
    else nuevos.delete(clave);
    setParams(nuevos, { replace: true });
  };

  const limpiar = () => {
    const nuevos = new URLSearchParams(params);
    ['tipos', 'v1', 'v2'].forEach((k) => nuevos.delete(k));
    setParams(nuevos, { replace: true });
  };
  const [filtrando, setFiltrando] = useState(false);
  const grupos = info
    ? [
        { clave: 'tipos', titulo: 'Tipo de prenda', valores: info.tipos, muestra: false },
        ...info.atributos.map((a) => ({ clave: `v${a.numero}`, titulo: a.nombre, valores: a.valores, muestra: a.numero === 2 })),
      ]
    : [];
  const activos = grupos.flatMap((g) => g.valores.filter((v) => filtros[g.clave].includes(v.id)).map((v) => ({ clave: g.clave, id: v.id, nombre: v.nombre, muestra: g.muestra ? v.colorHex : null })));
  const cuentaFiltros = activos.length;

  if (error)
    return (
      <main className="login">
        <div className="login__caja">
          <p>{error}</p>
        </div>
      </main>
    );
  if (!info) return <div className="cargando">Cargando…</div>;
  const c = info.comercio;
  return (
    <div className="tienda">
      <Encabezado comercio={c} slug={slug} />
      <main className="contenido" style={{ paddingTop: 14, paddingBottom: 40 }}>
        <Portada comercio={c} />
        <div className="buscar-fila">
          <form
            className="buscador"
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const nuevos = new URLSearchParams(params);
              if (texto.trim()) nuevos.set('q', texto.trim());
              else nuevos.delete('q');
              setParams(nuevos, { replace: true });
            }}
          >
            <IconoBuscar />
            <input className="input" type="search" placeholder="Buscar" aria-label="Buscar en el catálogo" value={texto} onChange={(e) => setTexto(e.target.value)} enterKeyHint="search" />
            {texto && (
              <button type="button" className="icono-btn" aria-label="Borrar búsqueda" onClick={() => setTexto('')}>
                <IconoCerrar />
              </button>
            )}
          </form>
          <button type="button" className="btn btn--filtrar" onClick={() => setFiltrando(true)} aria-label="Filtrar productos">
            <IconoFiltro />
            <span>Filtrar</span>
            {cuentaFiltros > 0 && <span className="btn--filtrar__cuenta num">{cuentaFiltros}</span>}
          </button>
        </div>
        {activos.length > 0 && (
          <div className="chips chips--fila filtros-activos">
            {activos.map((f) => (
              <button type="button" key={f.clave + f.id} className="filtro-activo" onClick={() => alternar(f.clave, f.id)} aria-label={`Quitar filtro ${f.nombre}`}>
                {f.muestra && <span className="muestra" style={{ background: f.muestra }} />}
                {f.nombre} <span aria-hidden="true">×</span>
              </button>
            ))}
            <button type="button" className="filtro-limpiar" onClick={limpiar}>Quitar todos</button>
          </div>
        )}
        <p className="tenue" style={{ margin: '14px 0 10px' }}>
          {datos ? `${datos.total} ${datos.total === 1 ? 'producto' : 'productos'}` : ' '}
        </p>
        <div className="grilla-productos">
          {datos?.resultados.map((m) => (
            <Link key={m.numero} className="producto" to={`/p/${m.codigo}`}>
              <div className="producto__foto">{m.foto && <img src={m.foto} alt="" loading="lazy" />}</div>
              <div className="producto__cuerpo">
                <span className="producto__nombre">{m.nombre}</span>
                <span className="producto__precio num">{plata(m.precio)}</span>
              </div>
            </Link>
          ))}
        </div>
        {datos && datos.total === 0 && <EstadoVacio icono={<IconoBuscar />} titulo="No encontramos nada">Probá con otra palabra o quitá algún filtro.</EstadoVacio>}
        <PieTienda comercio={c} />
      </main>
      {filtrando && (
        <Hoja titulo="Filtrar" onCerrar={() => setFiltrando(false)}>
          {grupos.map((g) => (
            <section key={g.clave} className="filtro-grupo">
              <h3 className="filtro-grupo__titulo">{g.titulo}</h3>
              <div className="chips">
                {g.valores.map((v) => {
                  const activo = filtros[g.clave].includes(v.id);
                  const cuenta = datos?.conteos?.[g.clave]?.[v.id] || 0;
                  if (!activo && cuenta === 0) return null;
                  return (
                    <Chip key={v.id} activo={activo} onClick={() => alternar(g.clave, v.id)} muestra={g.muestra ? v.colorHex : undefined}>
                      {v.nombre}
                    </Chip>
                  );
                })}
              </div>
            </section>
          ))}
          <div className="filtro-pie">
            <button type="button" className="btn" onClick={limpiar} disabled={!cuentaFiltros}>Quitar todos</button>
            <button type="button" className="btn btn--primario" onClick={() => setFiltrando(false)}>Ver {datos ? datos.total : ''} {datos?.total === 1 ? 'producto' : 'productos'}</button>
          </div>
        </Hoja>
      )}
      {c.whatsapp && (
        <a className="whatsapp-flotante" href={linkWhatsapp(c.whatsapp, '¡Hola! Quería hacer una consulta.')} target="_blank" rel="noreferrer" aria-label="Escribir por WhatsApp">
          <IconoWhatsapp />
        </a>
      )}
    </div>
  );
}

export function IconoWhatsapp() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.4-.3Z" />
    </svg>
  );
}

function IconoInstagram() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="3.5" width="17" height="17" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.2" cy="6.8" r=".6" fill="currentColor" />
    </svg>
  );
}
function IconoUbicacion() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21Z" />
      <circle cx="12" cy="9.5" r="2.5" />
    </svg>
  );
}
function IconoFiltro() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="8" cy="17" r="2" />
    </svg>
  );
}

/** Una línea con el horario y accesos rápidos (WhatsApp, Instagram, ubicación): sin ocupar media pantalla. */
function Portada({ comercio }) {
  return (
    <div className="portada-linea">
      <p className="portada-linea__texto">{comercio.horario || comercio.presentacion || ' '}</p>
      <div className="portada-linea__accesos">
        {comercio.whatsapp && (
          <a className="acceso" href={linkWhatsapp(comercio.whatsapp, '¡Hola! Quería hacer una consulta.')} target="_blank" rel="noreferrer" aria-label="Escribinos por WhatsApp" title="WhatsApp">
            <IconoWhatsapp />
          </a>
        )}
        {comercio.instagram && (
          <a className="acceso" href={`https://instagram.com/${comercio.instagram}`} target="_blank" rel="noreferrer" aria-label={`Instagram @${comercio.instagram}`} title={`@${comercio.instagram}`}>
            <IconoInstagram />
          </a>
        )}
        {comercio.direccion && (
          <a className="acceso" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(comercio.direccion)}`} target="_blank" rel="noreferrer" aria-label="Cómo llegar" title="Cómo llegar">
            <IconoUbicacion />
          </a>
        )}
      </div>
    </div>
  );
}

export function PieTienda({ comercio }) {
  if (!comercio.direccion && !comercio.horario && !comercio.whatsapp) return <PieMarca />;
  return (
    <>
    <footer className="seccion tarjeta" style={{ marginTop: 28 }}>
      <strong>{comercio.nombre}</strong>
      {comercio.direccion && <div className="tenue">{comercio.direccion}</div>}
      {comercio.horario && <div className="tenue">{comercio.horario}</div>}
      {comercio.whatsapp && (
        <a href={linkWhatsapp(comercio.whatsapp, '¡Hola!')} target="_blank" rel="noreferrer" className="tenue">
          WhatsApp {comercio.whatsapp}
        </a>
      )}
    </footer>
    <PieMarca />
    </>
  );
}
