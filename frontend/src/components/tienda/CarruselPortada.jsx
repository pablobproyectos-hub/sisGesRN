import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

const CADA_MS = 3800;
const sinMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const enDosFrames = (fn) => requestAnimationFrame(() => requestAnimationFrame(fn));

function useEscritorio() {
  const [si, setSi] = useState(() => window.matchMedia('(min-width: 900px)').matches);
  useEffect(() => {
    const m = window.matchMedia('(min-width: 900px)');
    const cambia = () => setSi(m.matches);
    m.addEventListener('change', cambia);
    return () => m.removeEventListener('change', cambia);
  }, []);
  return si;
}

/**
 * Fotos de portada que pasan solas, sin fin: de a una en el celular y de a tres en la compu.
 * Se puede deslizar con el dedo, usar las flechas o pausarlo.
 */
function Pista({ fotos, porVista }) {
  const n = fotos.length;
  const gira = n > porVista;
  const lista = gira ? [...fotos, ...fotos.slice(0, porVista)] : fotos;
  const [i, setI] = useState(0);
  const [anima, setAnima] = useState(true);
  const [pausa, setPausa] = useState(sinMovimiento);
  const toque = useRef(null);
  const deslizo = useRef(false);

  const siguiente = () => setI((v) => (v >= n ? 1 : v + 1));
  const anterior = () => {
    if (i > 0) return setI(i - 1);
    setAnima(false);
    setI(n);
    enDosFrames(() => { setAnima(true); setI(n - 1); });
  };

  useEffect(() => {
    if (!gira || pausa) return undefined;
    const t = setTimeout(siguiente, CADA_MS);
    return () => clearTimeout(t);
  }, [i, gira, pausa]); // eslint-disable-line react-hooks/exhaustive-deps

  // Al llegar a las copias del final se vuelve al principio sin que se note.
  const alTerminar = (e) => {
    if (e.target !== e.currentTarget || i < n) return;
    setAnima(false);
    setI(0);
    enDosFrames(() => setAnima(true));
  };

  return (
    <section
      className="z-hero"
      aria-roledescription="carrusel"
      aria-label="Fotos destacadas"
      onPointerDown={(e) => { toque.current = e.clientX; deslizo.current = false; }}
      onPointerUp={(e) => {
        const dx = toque.current === null ? 0 : e.clientX - toque.current;
        toque.current = null;
        if (!gira || Math.abs(dx) < 40) return;
        deslizo.current = true;
        if (dx < 0) siguiente();
        else anterior();
      }}
      onClickCapture={(e) => { if (deslizo.current) { e.preventDefault(); deslizo.current = false; } }}
    >
      <div className="z-hero__pista" style={{ transform: `translate3d(-${(i * 100) / porVista}%, 0, 0)`, transition: anima ? undefined : 'none' }} onTransitionEnd={alTerminar}>
        {lista.map((f, k) => (
          <Link key={`${f.codigo}-${k}`} to={`/p/${f.codigo}`} className="z-hero__foto" style={{ flexBasis: `${100 / porVista}%` }} aria-label={f.nombre} tabIndex={k >= i && k < i + porVista ? 0 : -1} draggable={false}>
            <img src={f.foto} alt="" draggable={false} loading={k <= porVista ? 'eager' : 'lazy'} />
          </Link>
        ))}
      </div>
      <div className="z-hero__marca" aria-hidden="true">Rosa Negra</div>
      {gira && (
        <div className="z-hero__controles">
          <button type="button" onClick={anterior} aria-label="Foto anterior">←</button>
          <button type="button" onClick={() => setPausa((p) => !p)} aria-pressed={pausa}>{pausa ? 'Seguir' : 'Pausa'}</button>
          <span className="num">{String((i % n) + 1).padStart(2, '0')} / {String(n).padStart(2, '0')}</span>
          <button type="button" onClick={siguiente} aria-label="Foto siguiente">→</button>
        </div>
      )}
    </section>
  );
}

export default function CarruselPortada({ fotos }) {
  const porVista = useEscritorio() ? Math.max(1, Math.min(3, fotos.length)) : 1;
  return <Pista key={porVista} fotos={fotos} porVista={porVista} />;
}
