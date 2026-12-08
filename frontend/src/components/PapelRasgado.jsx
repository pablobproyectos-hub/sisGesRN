import { useEffect, useMemo, useRef } from 'react';

/** Número pseudoaleatorio con semilla (el mismo rasgón sale igual en las dos mitades). */
function azar(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Borde irregular del rasgón: devuelve los clip-path de las dos mitades. */
export function generarRasgon(direccion = 'h', semilla = 1, pasos = 80) {
  const r = azar(semilla);
  const pts = [];
  let deriva = 0;
  for (let i = 0; i <= pasos; i++) {
    const t = (i / pasos) * 100;
    deriva = deriva * 0.93 + (r() - 0.5) * 2.4; // ondulación lenta
    const diente = r() < 0.18 ? (r() - 0.5) * 3.2 : (r() - 0.5) * 0.7; // dientes y fibras finas
    const base = direccion === 'd' ? 50 + (t - 50) * 0.7 : 50;
    pts.push([t, Math.min(97, Math.max(3, base + deriva + diente))]);
  }
  const fmt = (p) => `${p[0].toFixed(2)}% ${p[1].toFixed(2)}%`;
  if (direccion === 'v') {
    // el rasgón corre de arriba a abajo: se intercambian los ejes
    const v = pts.map(([t, o]) => [o, t]);
    return {
      a: `polygon(0% 0%, ${v.map(fmt).join(', ')}, 0% 100%)`.replace('0% 0%, ', '0% 0%, '),
      b: `polygon(100% 0%, ${v.map(fmt).join(', ')}, 100% 100%)`,
    };
  }
  return {
    a: `polygon(0% 0%, 100% 0%, ${[...pts].reverse().map(fmt).join(', ')})`,
    b: `polygon(${pts.map(fmt).join(', ')}, 100% 100%, 0% 100%)`,
  };
}

/** Filtro SVG que "deshilacha" el borde del papel (una sola vez en la página). */
export function FiltroRasgon() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <filter id="rasgon" x="-2%" y="-2%" width="104%" height="104%">
        <feTurbulence type="fractalNoise" baseFrequency="0.045 0.09" numOctaves="2" seed="7" result="ruido" />
        <feDisplacementMap in="SourceGraphic" in2="ruido" scale="7" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

/**
 * Hoja de papel que cubre la pantalla y se rasga en dos, dejando ver lo que hay detrás.
 *  - rasgando=false: la hoja está entera (se ve `children`, ej. el logo).
 *  - rasgando=true: las dos mitades se separan y al terminar se llama onFin().
 *  - direccion: 'h' (rasgón horizontal), 'v' (vertical) o 'd' (diagonal).
 * Solo anima transform/opacity (no repinta): corre a 60 fps.
 */
export default function PapelRasgado({ direccion = 'h', duracion = 700, rasgando = false, semilla = 1, onFin, children, claseExtra = '' }) {
  const clips = useMemo(() => generarRasgon(direccion, semilla), [direccion, semilla]);
  const fin = useRef(onFin);
  fin.current = onFin;
  useEffect(() => {
    if (!rasgando) return undefined;
    const t = setTimeout(() => fin.current && fin.current(), duracion + 60);
    return () => clearTimeout(t);
  }, [rasgando, duracion]);
  const estilo = { '--rasgon-dur': `${duracion}ms` };
  return (
    <div className={`rasgon rasgon--${direccion}${rasgando ? ' rasgon--abierto' : ''} ${claseExtra}`} style={estilo}>
      <div className="rasgon__mov rasgon__mov--a">
        <div className="rasgon__borde">
          <div className="rasgon__fibra" style={{ clipPath: clips.a, WebkitClipPath: clips.a }} />
          <div className="rasgon__papel" style={{ clipPath: clips.a, WebkitClipPath: clips.a }}>
            <div className="rasgon__contenido">{children}</div>
          </div>
        </div>
      </div>
      <div className="rasgon__mov rasgon__mov--b" aria-hidden="true">
        <div className="rasgon__borde">
          <div className="rasgon__fibra rasgon__fibra--b" style={{ clipPath: clips.b, WebkitClipPath: clips.b }} />
          <div className="rasgon__papel" style={{ clipPath: clips.b, WebkitClipPath: clips.b }}>
            <div className="rasgon__contenido">{children}</div>
          </div>
        </div>
      </div>
    </div>
  );
}
