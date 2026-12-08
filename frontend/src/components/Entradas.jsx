import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import PapelRasgado, { FiltroRasgon } from './PapelRasgado';
import Logo from './Logo';
import { esRutaTienda } from '../lib/ruta';

const CLAVE_INTRO = 'rn_intro';

const sinMovimiento = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** La intro y las transiciones de papel son SOLO de la tienda online; el panel queda simple. */
const esInicio = (p) => p === '/';

/** Hoja de bienvenida: una vez por sesión. Se rasga sola, enseguida (tocar también la abre) y deja ver la página, que ya cargó. */
export function Intro() {
  const [fase, setFase] = useState(() => {
    try {
      if (sessionStorage.getItem(CLAVE_INTRO) || !esInicio(window.location.pathname)) return 'fuera';
    } catch { /* sin almacenamiento */ }
    return 'cerrada';
  });
  const auto = useRef();
  const rasgar = () => {
    setFase((f) => (f === 'cerrada' ? 'rasgando' : f));
    try { sessionStorage.setItem(CLAVE_INTRO, '1'); } catch { /* ok */ }
    document.documentElement.classList.add('intro-abierta');
    setTimeout(() => document.documentElement.classList.remove('intro-abierta'), 1100);
  };
  useEffect(() => {
    if (fase !== 'cerrada') return undefined;
    auto.current = setTimeout(rasgar, 1300); // sola: nadie tiene que tocar nada
    return () => clearTimeout(auto.current);
  }, [fase]);
  useEffect(() => {
    if (fase === 'fuera') return undefined;
    const alto = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = alto; };
  }, [fase]);
  if (fase === 'fuera') return null;
  const reducido = sinMovimiento();
  return (
    <div className={`intro${fase === 'rasgando' ? ' intro--abierta' : ''}`} role="dialog" aria-label="Bienvenida a Rosa Negra" onClick={rasgar}>
      <PapelRasgado direccion="h" duracion={reducido ? 300 : 1100} rasgando={fase === 'rasgando'} semilla={11} onFin={() => setFase('fuera')} claseExtra="rasgon--intro">
        <div className="intro__centro">
          <Logo completo invertido className="intro__logo" />
        </div>
      </PapelRasgado>
      <button type="button" className="intro__saltar" onClick={(e) => { e.stopPropagation(); rasgar(); }}>Saltar</button>
    </div>
  );
}

/**
 * Transición de ruta: un papel tapa la pantalla y se rasga mostrando lo que sigue.
 * Solo en la tienda (~600 ms). El panel de gestión no lleva transiciones.
 * No toca el historial ni las rutas: el botón atrás y los links directos andan igual.
 */
export function TransicionRuta() {
  const { pathname } = useLocation();
  const tipo = useNavigationType();
  const anterior = useRef(pathname);
  const [t, setT] = useState(null);
  useLayoutEffect(() => {
    if (anterior.current === pathname) return;
    const vengo = anterior.current;
    anterior.current = pathname;
    if (!esRutaTienda(pathname) || !esRutaTienda(vengo)) return; // solo dentro de la tienda
    if (document.documentElement.classList.contains('intro-abierta')) return;
    let direccion = 'h';
    if (tipo === 'POP') direccion = 'v';
    else if (/\/p\/[^/]+$/.test(pathname) && !/\/p\//.test(vengo)) direccion = 'd';
    setT({ id: Date.now(), direccion, duracion: sinMovimiento() ? 200 : 620 });
  }, [pathname, tipo]);
  const [abierto, setAbierto] = useState(false);
  useEffect(() => {
    if (!t) { setAbierto(false); return undefined; }
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setAbierto(true)));
    return () => cancelAnimationFrame(r);
  }, [t]);
  if (!t) return null;
  return (
    <div className="transicion" aria-hidden="true">
      <PapelRasgado key={t.id} direccion={t.direccion} duracion={t.duracion} rasgando={abierto} semilla={t.id % 997} onFin={() => setT(null)} />
    </div>
  );
}

export { FiltroRasgon };
