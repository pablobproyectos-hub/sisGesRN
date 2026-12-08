import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { Chip, EstadoVacio } from '../components/Comunes';
import { IconoAtras, IconoBuscar, IconoCarrito } from '../components/Iconos';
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
export function BolsaBoton({ slug }) {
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
    <Link className="icono-btn bolsa-btn" to={`/t/${slug}/carrito`} aria-label={`Carrito, ${mostrada} ${mostrada === 1 ? 'prenda' : 'prendas'}`} data-bolsa>
      <IconoCarrito />
      {mostrada > 0 && <span className="bolsa-btn__cuenta num" key={mostrada}>{mostrada}</span>}
    </Link>
  );
}

export function Encabezado({ comercio, slug, atras }) {
  return (
    <header className="barra">
      <div className="barra__fila">
        {atras && (
          <Link className="icono-btn" to={`/t/${slug}`} aria-label="Volver al catálogo">
            <IconoAtras />
          </Link>
        )}
        <Logo invertido className="marca-barra" />
        <div className="barra__titulo">{comercio?.nombre || ' '}</div>
        <BolsaBoton slug={slug} />
      </div>
    </header>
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
  const chips = (clave, valores, conMuestra) =>
    valores.map((v) => {
      const cuenta = datos?.conteos?.[clave]?.[v.id] || 0;
      const activo = filtros[clave].includes(v.id);
      if (!activo && cuenta === 0) return null;
      return (
        <Chip key={v.id} activo={activo} onClick={() => alternar(clave, v.id)} muestra={conMuestra ? v.colorHex : undefined}>
          {v.nombre}
        </Chip>
      );
    });

  return (
    <div className="tienda">
      <Encabezado comercio={c} slug={slug} />
      <main className="contenido" style={{ paddingTop: 14, paddingBottom: 40 }}>
        <Portada comercio={c} />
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
        </form>
        <div className="chips chips--fila" style={{ marginTop: 12 }}>
          {chips('tipos', info.tipos)}
        </div>
        {info.atributos.map((a) => (
          <div key={a.numero} className="chips chips--fila" style={{ marginTop: 8 }}>
            {chips(`v${a.numero}`, a.valores, a.numero === 2)}
          </div>
        ))}
        <p className="tenue" style={{ margin: '14px 0 10px' }}>
          {datos ? `${datos.total} ${datos.total === 1 ? 'producto' : 'productos'}` : ' '}
        </p>
        <div className="grilla-productos">
          {datos?.resultados.map((m) => (
            <Link key={m.numero} className="producto" to={`/t/${slug}/p/${m.codigo}`}>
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

/** Presentación del local arriba del catálogo. */
function Portada({ comercio }) {
  const iniciales = comercio.nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase();
  return (
    <section className="portada">
      <div className="portada__fila">
        <span className="perfil__avatar" aria-hidden="true">
          {iniciales}
        </span>
        <div style={{ minWidth: 0 }}>
          <h1 className="portada__nombre">{comercio.nombre}</h1>
          {comercio.horario && <div className="muy-tenue">{comercio.horario}</div>}
        </div>
      </div>
      {comercio.presentacion && <p className="tenue portada__texto">{comercio.presentacion}</p>}
      <div className="portada__botones">
        {comercio.whatsapp && (
          <a className="btn btn--whatsapp btn--chico" href={linkWhatsapp(comercio.whatsapp, '¡Hola! Quería hacer una consulta.')} target="_blank" rel="noreferrer">
            <IconoWhatsapp /> WhatsApp
          </a>
        )}
        {comercio.instagram && (
          <a className="btn btn--chico" href={`https://instagram.com/${comercio.instagram}`} target="_blank" rel="noreferrer">
            @{comercio.instagram}
          </a>
        )}
        {comercio.direccion && (
          <a className="btn btn--chico" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(comercio.direccion)}`} target="_blank" rel="noreferrer">
            Cómo llegar
          </a>
        )}
      </div>
    </section>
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
