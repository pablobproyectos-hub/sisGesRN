import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { Chip } from '../components/Comunes';
import { IconoAtras, IconoBuscar } from '../components/Iconos';
import { useBolsa } from '../lib/bolsa';
import { PieMarca } from '../components/Logo';
import Tarjeta from '../components/tienda/Tarjeta';
import CarruselPortada from '../components/tienda/CarruselPortada';
import PanelLateral from '../components/tienda/PanelLateral';
import MenuTienda, { GENEROS, plural } from '../components/tienda/MenuTienda';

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
    <Link className="z-carrito bolsa-btn" to="/carrito" aria-label={`Carrito, ${mostrada} ${mostrada === 1 ? 'prenda' : 'prendas'}`} {...(flotante ? { 'data-bolsa-flotante': true } : { 'data-bolsa': true })}>
      <span className="z-carrito__texto">Carrito</span>
      <span className="z-carrito__cuenta num" key={mostrada}>{mostrada}</span>
    </Link>
  );
}

/** Barra de la tienda: menú, marca, buscar y carrito. Sobre la portada es transparente hasta que se baja. */
export function Encabezado({ slug, atras, sobreFoto = false }) {
  const [menu, setMenu] = useState(false);
  const [bajo, setBajo] = useState(false);
  useEffect(() => {
    if (!sobreFoto) return undefined;
    const alBajar = () => setBajo(window.scrollY > window.innerHeight * 0.7);
    alBajar();
    window.addEventListener('scroll', alBajar, { passive: true });
    return () => window.removeEventListener('scroll', alBajar);
  }, [sobreFoto]);
  return (
    <header className={`z-barra${sobreFoto ? ' z-barra--fija' : ''}${sobreFoto && !bajo ? ' z-barra--foto' : ''}`}>
      <div className="z-barra__izq">
        <button type="button" className="z-hamburguesa" onClick={() => setMenu(true)} aria-label="Abrir el menú" aria-expanded={menu} />
        {atras && (
          <Link className="z-volver" to="/" aria-label="Volver al inicio">
            <IconoAtras />
          </Link>
        )}
      </div>
      <Link to="/" className="z-barra__marca" onClick={() => window.scrollTo(0, 0)}>Rosa Negra</Link>
      <div className="z-barra__der">
        <Link className="z-buscar" to="/?ver=todo&buscar=1" aria-label="Buscar">
          <IconoBuscar />
          <span>Buscar</span>
        </Link>
        <BolsaBoton slug={slug} />
      </div>
      {menu && <MenuTienda slug={slug} onCerrar={() => setMenu(false)} />}
    </header>
  );
}

const PARAMS_CATALOGO = ['ver', 'genero', 'seccion', 'tipos', 'v1', 'v2', 'q'];

export function Tienda() {
  const { slug } = useParams();
  const { info, error } = useTienda(slug);
  const [params] = useSearchParams();
  const enCatalogo = PARAMS_CATALOGO.some((k) => params.get(k));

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
      <Encabezado comercio={c} slug={slug} sobreFoto={!enCatalogo} />
      {enCatalogo ? <Catalogo key={`${params.get('genero')}|${params.get('seccion')}`} slug={slug} info={info} /> : <Inicio slug={slug} info={info} />}
      <PieTienda comercio={c} />
      {c.whatsapp && (
        <a className="whatsapp-flotante" href={linkWhatsapp(c.whatsapp, '¡Hola! Quería hacer una consulta.')} target="_blank" rel="noreferrer" aria-label="Escribir por WhatsApp">
          <IconoWhatsapp />
        </a>
      )}
    </div>
  );
}

/** Fila de productos que se desliza, con su título y "Ver todo". */
function Riel({ titulo, a, productos }) {
  if (!productos.length) return null;
  return (
    <section className="z-riel">
      <div className="z-riel__cabeza">
        <h2>{titulo}</h2>
        <Link to={a} onClick={() => window.scrollTo(0, 0)}>Ver todo</Link>
      </div>
      <div className="z-riel__pista">
        {productos.map((m, i) => <Tarjeta key={m.numero} m={m} i={i} />)}
      </div>
    </section>
  );
}

/** Portada: carrusel, lo nuevo, las oportunidades (si hay) y las dos entradas Mujer / Hombre. */
function Inicio({ slug, info }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    const traer = (query) => api(`/c/${slug}/tienda/productos`, { query }).then((r) => r.resultados).catch(() => []);
    Promise.all([traer({ limite: 40 }), traer({ novedades: '1', limite: 12 }), traer({ ofertas: '1', limite: 12 }), traer({ genero: 'mujer', limite: 12 }), traer({ genero: 'hombre', limite: 12 })])
      .then(([todos, nuevos, ofertas, mujer, hombre]) => setD({ todos, nuevos, ofertas, mujer, hombre }));
  }, [slug]);

  // Primero lo nuevo; sin fotos repetidas.
  const portada = useMemo(() => {
    if (!d) return [];
    const vistas = new Set();
    return [...d.nuevos, ...d.todos].filter((m) => m.foto && !vistas.has(m.foto) && vistas.add(m.foto)).slice(0, 9);
  }, [d]);

  if (!d) return <div className="z-hero z-hero--cargando" />;
  const usadas = new Set();
  const puertas = GENEROS.map(([valor, nombre]) => {
    const m = d[valor].find((x) => x.foto && !usadas.has(x.foto)) || d[valor].find((x) => x.foto);
    if (m) usadas.add(m.foto);
    return { valor, nombre, foto: m?.foto, hay: d[valor].length > 0 };
  }).filter((p) => p.hay);

  return (
    <main>
      {portada.length > 0 ? <CarruselPortada fotos={portada} /> : <div className="z-hero z-hero--vacia"><div className="z-hero__marca">Rosa Negra</div></div>}
      <Riel titulo="Novedades" a="/?seccion=novedades" productos={d.nuevos} />
      {puertas.length > 0 && (
        <section className="z-puertas">
          {puertas.map((p) => (
            <Link key={p.valor} to={`/?genero=${p.valor}`} onClick={() => window.scrollTo(0, 0)} className="z-puerta">
              {p.foto && <img src={p.foto} alt="" loading="lazy" />}
              <span>{p.nombre}</span>
            </Link>
          ))}
        </section>
      )}
      <Riel titulo="Oportunidades" a="/?seccion=oportunidades" productos={d.ofertas} />
      <div className="z-todo">
        <Link className="z-boton" to="/?ver=todo" onClick={() => window.scrollTo(0, 0)}>Ver toda la colección</Link>
      </div>
    </main>
  );
}

const ORDENES = [['', 'Novedad'], ['precio_asc', 'Precio ascendente'], ['precio_desc', 'Precio descendente']];

function Catalogo({ slug, info }) {
  const [params, setParams] = useSearchParams();
  const [datos, setDatos] = useState(null);
  const [texto, setTexto] = useState(params.get('q') || '');
  const [vista, setVista] = useState(2);
  const [filtrando, setFiltrando] = useState(false);
  const buscador = useRef(null);
  const genero = params.get('genero');
  const seccion = params.get('seccion');
  const orden = params.get('orden') || '';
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
    if (params.get('buscar')) buscador.current?.focus();
  }, [params]);

  /** Cambia parámetros de la dirección sin perder los demás. */
  const poner = (cambios) => {
    const nuevos = new URLSearchParams(params);
    nuevos.delete('buscar');
    nuevos.set('ver', 'todo');
    for (const [k, v] of Object.entries(cambios)) {
      if (v) nuevos.set(k, v);
      else nuevos.delete(k);
    }
    setParams(nuevos, { replace: true });
  };

  // Al escribir, el catálogo se va filtrando solo (espera un momento entre letras).
  useEffect(() => {
    const limpio = texto.trim();
    if (limpio === (params.get('q') || '')) return undefined;
    const t = setTimeout(() => poner({ q: limpio }), 250);
    return () => clearTimeout(t);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let vigente = true;
    const query = { ...filtros, genero, orden, novedades: seccion === 'novedades' ? '1' : undefined, ofertas: seccion === 'oportunidades' ? '1' : undefined, limite: 120 };
    api(`/c/${slug}/tienda/productos`, { query }).then((r) => vigente && setDatos(r)).catch(() => {});
    return () => { vigente = false; };
  }, [slug, filtros, genero, seccion, orden]);

  const alternar = (clave, id) => {
    const lista = filtros[clave].includes(id) ? filtros[clave].filter((x) => x !== id) : [...filtros[clave], id];
    poner({ [clave]: lista.join(',') });
  };
  const limpiar = () => poner({ v1: '', v2: '', orden: '' });

  const grupos = info.atributos.map((a) => ({ clave: `v${a.numero}`, titulo: a.nombre, valores: a.valores, muestra: a.numero === 2 }));
  const cuentaFiltros = filtros.v1.length + filtros.v2.length + (orden ? 1 : 0);
  const categorias = info.tipos.filter((t) => filtros.tipos.includes(t.id) || datos?.conteos?.tipos?.[t.id]);
  const nombreGenero = GENEROS.find(([v]) => v === genero)?.[1];
  const titulo = [nombreGenero, { novedades: 'Novedades', oportunidades: 'Oportunidades' }[seccion]].filter(Boolean).join(' · ') || 'Colección';

  return (
    <main className="z-catalogo">
      <h1 className="z-titulo">{titulo}</h1>
      <nav className="z-categorias" aria-label="Categorías">
        <button type="button" aria-pressed={filtros.tipos.length === 0} onClick={() => poner({ tipos: '' })}>Ver todo</button>
        {categorias.map((t) => (
          <button type="button" key={t.id} aria-pressed={filtros.tipos.includes(t.id)} onClick={() => poner({ tipos: filtros.tipos.length === 1 && filtros.tipos[0] === t.id ? '' : String(t.id) })}>
            {plural(t.nombre)}
          </button>
        ))}
      </nav>

      <div className="z-herramientas">
        <form className="z-campo" role="search" onSubmit={(e) => { e.preventDefault(); poner({ q: texto.trim() }); buscador.current?.blur(); }}>
          <input ref={buscador} type="search" placeholder="Buscar" aria-label="Buscar en el catálogo" value={texto} onChange={(e) => setTexto(e.target.value)} enterKeyHint="search" />
        </form>
        <button type="button" className="z-texto" onClick={() => setFiltrando(true)}>
          Filtros{cuentaFiltros > 0 && ` (${cuentaFiltros})`}
        </button>
        <div className="z-vista" role="group" aria-label="Vista">
          <span aria-hidden="true">Vista</span>
          {[1, 2, 3].map((v) => (
            <button type="button" key={v} aria-pressed={vista === v} onClick={() => setVista(v)}>{v}</button>
          ))}
        </div>
      </div>

      <p className="z-cuenta" role="status">{datos ? `${datos.total} ${datos.total === 1 ? 'producto' : 'productos'}` : ' '}</p>
      <div className={`z-grilla z-grilla--${vista}`}>
        {datos?.resultados.map((m, i) => <Tarjeta key={m.numero} m={m} i={i} />)}
      </div>
      {datos && datos.total === 0 && (
        <div className="z-vacio">
          <h2>{seccion === 'novedades' && !filtros.q ? 'Todavía no hay novedades' : seccion === 'oportunidades' && !filtros.q ? 'Hoy no hay oportunidades' : 'No encontramos nada'}</h2>
          <Link className="z-boton" to={genero ? `/?genero=${genero}` : '/?ver=todo'}>Ver la colección</Link>
        </div>
      )}

      {filtrando && (
        <PanelLateral lado="der" titulo="Filtros" onCerrar={() => setFiltrando(false)} className="z-filtros">
          <div className="z-filtros__cuerpo">
            <section>
              <h3><span aria-hidden="true">|01|</span> Ordenar por</h3>
              <div className="z-opciones">
                {ORDENES.map(([valor, nombre]) => (
                  <Chip key={nombre} activo={orden === valor} onClick={() => poner({ orden: valor })}>{nombre}</Chip>
                ))}
              </div>
            </section>
            {grupos.map((g, k) => (
              <section key={g.clave}>
                <h3><span aria-hidden="true">|0{k + 2}|</span> {g.titulo}</h3>
                <div className="z-opciones">
                  {g.valores.map((v) => {
                    const activo = filtros[g.clave].includes(v.id);
                    if (!activo && !datos?.conteos?.[g.clave]?.[v.id]) return null;
                    return (
                      <Chip key={v.id} activo={activo} onClick={() => alternar(g.clave, v.id)} muestra={g.muestra ? v.colorHex : undefined}>
                        {v.nombre}
                      </Chip>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
          <div className="z-filtros__pie">
            <button type="button" className="z-boton" onClick={limpiar} disabled={!cuentaFiltros}>Quitar</button>
            <button type="button" className="z-boton z-boton--lleno" onClick={() => setFiltrando(false)}>Ver resultados{datos ? ` (${datos.total})` : ''}</button>
          </div>
        </PanelLateral>
      )}
    </main>
  );
}

export function IconoWhatsapp() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.2-.2-.4-.3Z" />
    </svg>
  );
}

export function PieTienda({ comercio }) {
  if (!comercio.direccion && !comercio.horario && !comercio.whatsapp) return <PieMarca />;
  return (
    <>
      <footer className="z-pie">
        {comercio.horario && <span>{comercio.horario}</span>}
        {comercio.direccion && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(comercio.direccion)}`} target="_blank" rel="noreferrer">{comercio.direccion}</a>}
        {comercio.whatsapp && <a href={linkWhatsapp(comercio.whatsapp, '¡Hola!')} target="_blank" rel="noreferrer">WhatsApp {comercio.whatsapp}</a>}
        {comercio.instagram && <a href={`https://instagram.com/${comercio.instagram}`} target="_blank" rel="noreferrer">Instagram @{comercio.instagram}</a>}
      </footer>
      <PieMarca />
    </>
  );
}
