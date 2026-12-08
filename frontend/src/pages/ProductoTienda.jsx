import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { useBolsa, useFavoritos } from '../lib/bolsa';
import { EstadoVacio } from '../components/Comunes';
import { IconoAtras, IconoBuscar } from '../components/Iconos';
import { volarRosa } from '../components/Rosa';
import { Encabezado, IconoWhatsapp, PieTienda, linkWhatsapp, useTienda } from './Tienda';

const esVideo = (url) => /\.(mp4|webm|mov)(\?|$)/i.test(url);

/**
 * Galería: imagen principal grande con swipe, flechas, puntos y miniaturas. Acepta fotos y videos
 * (un video se reconoce por la extensión; los videos andan solos, mudos y en loop).
 */
function Galeria({ medios, alt, clave }) {
  const [actual, setActual] = useState(0);
  const pista = useRef(null);
  useEffect(() => setActual(0), [clave]);
  if (!medios.length) return <div className="galeria galeria--vacia"><span className="rotulo">Sin foto</span></div>;
  const ir = (i) => {
    const el = pista.current;
    if (!el) return;
    const n = Math.max(0, Math.min(medios.length - 1, i));
    el.scrollTo({ left: n * el.clientWidth, behavior: 'smooth' });
    setActual(n);
  };
  return (
    <div className="galeria" key={clave}>
      <div className="galeria__pista" ref={pista} onScroll={(e) => setActual(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {medios.map((m, i) => (
          <div className="galeria__slide" key={m.url}>
            {m.tipo === 'video' ? <video src={m.url} muted loop autoPlay playsInline preload="metadata" aria-label={alt} /> : <img src={m.url} alt={i === 0 ? alt : ''} loading={i === 0 ? 'eager' : 'lazy'} />}
          </div>
        ))}
      </div>
      {medios.length > 1 && (
        <>
          <button type="button" className="galeria__flecha galeria__flecha--ant" onClick={() => ir(actual - 1)} aria-label="Foto anterior" disabled={actual === 0}><IconoAtras /></button>
          <button type="button" className="galeria__flecha galeria__flecha--sig" onClick={() => ir(actual + 1)} aria-label="Foto siguiente" disabled={actual === medios.length - 1}><IconoAtras /></button>
          <div className="galeria__puntos" aria-hidden="true">{medios.map((m, i) => <span key={m.url} className={i === actual ? 'activo' : undefined} />)}</div>
          <div className="galeria__minis">
            {medios.map((m, i) => (
              <button type="button" key={m.url} className={i === actual ? 'activo' : undefined} onClick={() => ir(i)} aria-label={`Ver ${m.tipo === 'video' ? 'video' : 'foto'} ${i + 1}`}>
                {m.tipo === 'video' ? <span className="rotulo">▶</span> : <img src={m.url} alt="" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Talles como etiquetas de ropa colgadas de un hilo: se balancean y se "sellan" al elegir. */
function TallesEtiquetas({ talles, elegido, onElegir }) {
  return (
    <div className="talles" role="radiogroup" aria-label="Talle">
      <span className="talles__hilo" aria-hidden="true" />
      {talles.map((t, i) => {
        const activo = elegido === t.nombre;
        return (
          <div className="talle" key={t.nombre} style={{ '--i': i }}>
            <span className="talle__hebra" aria-hidden="true" />
            <button
              type="button"
              role="radio"
              aria-checked={activo}
              aria-disabled={t.agotado}
              aria-label={`Talle ${t.nombre}${t.agotado ? ', sin stock' : t.ultimo ? ', último disponible' : ''}`}
              className={`talle__tag${activo ? ' talle__tag--sellado' : ''}${t.agotado ? ' talle__tag--agotado' : ''}`}
              onClick={() => !t.agotado && onElegir(t.nombre)}
            >
              <span className="talle__hueco" aria-hidden="true" />
              <span className="talle__letra">{t.nombre}</span>
              {activo && <span className="talle__sello" aria-hidden="true">✓</span>}
            </button>
            <span className="talle__nota rotulo">{t.agotado ? 'sin stock' : t.ultimo ? 'último' : ' '}</span>
          </div>
        );
      })}
    </div>
  );
}

export default function ProductoTienda() {
  const { slug, codigo } = useParams();
  const { info, error } = useTienda(slug);
  const bolsa = useBolsa();
  const [favoritos, alternarFav] = useFavoritos();
  const [p, setP] = useState(null);
  const [errorP, setErrorP] = useState(null);
  const [color, setColor] = useState(null);
  const [talle, setTalle] = useState(null);
  const [relacionados, setRelacionados] = useState([]);
  const [aviso, setAviso] = useState('');
  const botonRef = useRef(null);

  useEffect(() => {
    if (!info) return;
    setP(null);
    setErrorP(null);
    api(`/c/${slug}/tienda/productos/${encodeURIComponent(codigo)}`)
      .then((r) => {
        setP(r);
        const v = r.variantes.find((x) => x.codigo === r.elegida);
        const colores = [...new Set(r.variantes.map((x) => x.valor2?.nombre).filter(Boolean))];
        setColor(v?.valor2?.nombre || (colores.length === 1 ? colores[0] : null));
        setTalle(v?.valor1?.nombre || null);
        window.scrollTo(0, 0);
      })
      .catch((e) => setErrorP(e.status === 404 ? 'Este producto ya no está disponible.' : e.message));
  }, [info, slug, codigo]);

  useEffect(() => {
    if (!p) return;
    api(`/c/${slug}/tienda/productos`, { query: { limite: 24 } })
      .then((r) => {
        const otros = r.resultados.filter((m) => m.numero !== p.numero);
        otros.sort((a, b) => (b.tipo === p.tipo) - (a.tipo === p.tipo));
        setRelacionados(otros.slice(0, 4));
      })
      .catch(() => {});
  }, [p, slug]);

  const colores = useMemo(() => {
    if (!p) return [];
    const mapa = new Map();
    for (const v of p.variantes) {
      if (!v.valor2) continue;
      const c = mapa.get(v.valor2.nombre) || { nombre: v.valor2.nombre, hex: v.valor2.colorHex, hay: false };
      if (!v.agotado) c.hay = true;
      mapa.set(v.valor2.nombre, c);
    }
    return [...mapa.values()];
  }, [p]);

  const talles = useMemo(() => {
    if (!p) return [];
    const mapa = new Map();
    for (const v of p.variantes) {
      if (!v.valor1) continue;
      if (color && v.valor2 && v.valor2.nombre !== color) continue;
      const t = mapa.get(v.valor1.nombre) || { nombre: v.valor1.nombre, agotado: true, ultimo: false };
      if (!v.agotado) { t.agotado = false; t.ultimo = v.ultimo; }
      mapa.set(v.valor1.nombre, t);
    }
    return [...mapa.values()];
  }, [p, color]);

  if (error) return <main className="login"><div className="login__caja"><p>{error}</p></div></main>;
  const c = info?.comercio;
  const sinTalle = p && p.variantes.length > 0 && p.variantes.every((v) => !v.valor1);
  const variante = p ? p.variantes.find((v) => (sinTalle || v.valor1?.nombre === talle) && (!colores.length || v.valor2?.nombre === color)) : null;
  // Si se eligió un color, primero van las fotos/videos de ese color y después las generales.
  const medios = useMemo(() => {
    if (!p) return [];
    const todos = (p.medios || p.fotos.map((url) => ({ url, tipo: esVideo(url) ? 'video' : 'foto', color: null })));
    if (!color) return todos;
    const propios = todos.filter((m) => m.color === color);
    const generales = todos.filter((m) => !m.color);
    return propios.length ? [...propios, ...generales] : todos;
  }, [p, color]);
  const esFav = p ? favoritos.includes(p.codigo) : false;

  const agregar = () => {
    if (!p) return;
    if (colores.length > 1 && !color) return setAviso('Elegí un color');
    if (!sinTalle && !talle) return setAviso('Elegí un talle');
    if (!variante || variante.agotado) return setAviso('Esa combinación está sin stock');
    setAviso('');
    bolsa.agregar(slug, { codigo: variante.codigo, modelo: p.codigo, nombre: p.nombre, talle: variante.valor1?.nombre || null, color: variante.valor2?.nombre || null, precio: p.precio, foto: (medios.find((m) => m.tipo !== 'video') || {}).url || p.fotos[0] || null });
    volarRosa(botonRef.current);
  };

  const mensaje = p ? `¡Hola! Quería consultar por ${p.nombre} (${variante ? variante.codigo : p.codigo}). ${window.location.origin}/p/${p.codigo}` : '';

  return (
    <div className="tienda">
      <Encabezado comercio={c} slug={slug} atras />
      <main className="contenido contenido--ficha" style={{ paddingTop: 14, paddingBottom: 40 }}>
        {errorP && (
          <EstadoVacio icono={<IconoBuscar />} titulo="Producto no disponible" accion={<Link className="btn btn--primario" to={`/`}>Ver el catálogo</Link>}>
            {errorP}
          </EstadoVacio>
        )}
        {!p && !errorP && <div className="cargando">Cargando…</div>}
        {p && (
          <>
            <div className="ficha-t">
              <Galeria medios={medios} alt={p.nombre} clave={`${p.codigo}-${color || ''}`} />
              <div className="ficha-t__info">
                <p className="rotulo ficha-t__tipo">{p.tipo || 'Rosa Negra'}</p>
                <div className="ficha-t__titulo">
                  <h1 className="ficha-t__nombre">{p.nombre}</h1>
                  <button type="button" className={`fav${esFav ? ' fav--si' : ''}`} onClick={() => alternarFav(p.codigo)} aria-pressed={esFav} aria-label={esFav ? 'Quitar de favoritos' : 'Guardar en favoritos'}>
                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-8-4.9-8-11A4.5 4.5 0 0 1 12 7a4.5 4.5 0 0 1 8 2.5c0 6.1-8 11-8 11Z" /></svg>
                  </button>
                </div>
                <div className="ficha-t__precio num">{plata(p.precio)}</div>
                {p.caracteristicas.length > 0 && <p className="ficha-t__desc">{p.caracteristicas.map((x) => x.opcion).join(' · ')}</p>}

                {!p.hayStock && <div className="aviso aviso--info">Por ahora no hay stock de este producto.</div>}

                {colores.length > 0 && (
                  <section className="ficha-t__bloque" aria-label="Color">
                    <div className="ficha-t__rotulo">
                      <span className="rotulo">Color</span>
                      <span className="ficha-t__valor">{color || (colores.length > 1 ? 'Elegí uno' : '')}</span>
                    </div>
                    <div className="colores" role="radiogroup" aria-label="Color">
                      {colores.map((co) => (
                        <button type="button" key={co.nombre} role="radio" aria-checked={color === co.nombre} aria-label={`${co.nombre}${co.hay ? '' : ', sin stock'}`} className={`color${color === co.nombre ? ' color--activo' : ''}${co.hay ? '' : ' color--agotado'}`} onClick={() => { setColor(co.nombre); setTalle(null); }}>
                          <span className="color__bola" style={{ background: co.hex || (/blanc/i.test(co.nombre) ? '#fff' : /negr/i.test(co.nombre) ? '#0a0a0a' : '#bdbdbd') }} />
                        </button>
                      ))}
                      {colores.length > 1 && <span className="muy-tenue colores__nota">También en {colores.length - 1 === 1 ? 'otro color' : `${colores.length - 1} colores más`}</span>}
                    </div>
                  </section>
                )}

                {!sinTalle && talles.length > 0 && (
                  <section className="ficha-t__bloque" aria-label="Talle">
                    <div className="ficha-t__rotulo">
                      <span className="rotulo">Talle</span>
                      <span className="ficha-t__valor">{talle || 'Elegí uno'}</span>
                    </div>
                    <TallesEtiquetas talles={talles} elegido={talle} onElegir={setTalle} />
                  </section>
                )}

                <p className="ficha-t__aviso" role="status" aria-live="polite">{aviso}</p>
                <button ref={botonRef} type="button" className="btn btn--primario btn--ancho btn--grande" onClick={agregar} disabled={!p.hayStock}>
                  Agregar al carrito
                </button>
                {c?.whatsapp && (
                  <a className="ficha-t__consulta" href={linkWhatsapp(c.whatsapp, mensaje)} target="_blank" rel="noreferrer">
                    <IconoWhatsapp /> Consultar por WhatsApp
                  </a>
                )}
                <p className="muy-tenue ficha-t__codigo">Código <span className="codigo">{variante ? variante.codigo : p.codigo}</span></p>
              </div>
            </div>

            {relacionados.length > 0 && (
              <section className="relacionados">
                <h2>También te puede <em>gustar</em></h2>
                <div className="grilla-productos">
                  {relacionados.map((m) => (
                    <Link key={m.numero} className="producto" to={`/p/${m.codigo}`}>
                      <div className="producto__foto">{m.foto && <img src={m.foto} alt="" loading="lazy" />}</div>
                      <div className="producto__cuerpo">
                        <span className="producto__nombre">{m.nombre}</span>
                        <span className="producto__precio num">{plata(m.precio)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
        {c && <PieTienda comercio={c} />}
      </main>
    </div>
  );
}
