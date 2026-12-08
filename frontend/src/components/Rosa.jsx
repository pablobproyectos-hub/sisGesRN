import { useEffect, useRef, useState } from 'react';

/** La Rosa Negra: ilustración simple y elegante en negro y blanco. */
export function RosaSVG({ className = '' }) {
  return (
    <svg viewBox="0 0 48 64" className={className} aria-hidden="true" focusable="false">
      <path d="M24 34c-1 9 1 18-1 28" stroke="#0a0a0a" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      <path d="M23.6 50c-8-1-11-6-11-10 6 0 10 3 11 10Z" fill="#0a0a0a" />
      <path d="M24 6C10 6 5 21 13 31c4 5 18 5 22 0 8-10 3-25-11-25Z" fill="#0a0a0a" />
      <path d="M24 12c-6 0-8 8-2.5 11 5 2.5 9-3.5 4.5-6.5" stroke="#fff" strokeWidth="1.5" fill="none" strokeLinecap="round" />
      <path d="M15.5 19c0 9 11 12 16 4" stroke="#fff" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <path d="M33 14c1.5 6-1 11-5 14" stroke="#fff" strokeWidth="1.1" fill="none" strokeLinecap="round" opacity=".7" />
    </svg>
  );
}

const sinMovimiento = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Lanza una rosa desde un elemento (o punto) hacia el ícono del carrito. */
export function volarRosa(desde) {
  const r = desde && desde.getBoundingClientRect ? desde.getBoundingClientRect() : null;
  const x = r ? r.left + r.width / 2 : window.innerWidth / 2;
  const y = r ? r.top + r.height / 2 : window.innerHeight / 2;
  window.dispatchEvent(new CustomEvent('rn-rosa', { detail: { x, y, id: Date.now() + Math.random() } }));
}

const DURACION = 1500;
const bezier = (a, c, b, t) => (1 - t) * (1 - t) * a + 2 * (1 - t) * t * c + t * t * b;

function RosaVuela({ x, y, onFin }) {
  const refs = useRef([]);
  useEffect(() => {
    // El carrito de la barra de arriba; si esa barra quedó fuera de la pantalla, el de la barra temporal.
    const enVista = (el) => { const q = el.getBoundingClientRect(); return q.width > 0 && q.bottom > 0 && q.top < window.innerHeight; };
    const destino = [...document.querySelectorAll('[data-bolsa]')].find(enVista) || document.querySelector('[data-bolsa-flotante]');
    const d = destino ? destino.getBoundingClientRect() : { left: window.innerWidth - 40, top: 30, width: 24, height: 24 };
    const x1 = d.left + d.width / 2;
    const y1 = d.top + d.height / 2;
    const reducido = sinMovimiento();
    const cx = (x + x1) / 2 + (x < x1 ? -60 : 60);
    const cy = Math.min(y, y1) - 150; // el arco sube antes de caer en el carrito
    const animaciones = [];
    refs.current.forEach((el, i) => {
      if (!el) return;
      const opac = i === 0 ? 1 : 0.18;
      if (reducido) {
        animaciones.push(el.animate([{ transform: `translate(${x1 - 20}px, ${y1 - 26}px) scale(0.5)`, opacity: 0 }, { transform: `translate(${x1 - 20}px, ${y1 - 26}px) scale(0.5)`, opacity: 1, offset: 0.4 }, { transform: `translate(${x1 - 20}px, ${y1 - 26}px) scale(0.5)`, opacity: 0 }], { duration: 500, fill: 'both' }));
        return;
      }
      const cuadros = [];
      for (let k = 0; k <= 32; k++) {
        const t = k / 32;
        const e = t * t * (3 - 2 * t); // suave al salir y al llegar
        const px = bezier(x, cx, x1, e) - 20;
        const py = bezier(y, cy, y1, e) - 26;
        const rot = -18 + e * 340;
        const esc = 1.15 - e * 0.7;
        cuadros.push({ transform: `translate(${px}px, ${py}px) rotate(${rot}deg) scale(${esc})`, opacity: k === 32 ? 0 : opac, offset: t });
      }
      animaciones.push(el.animate(cuadros, { duration: DURACION, delay: i * 90, easing: 'linear', fill: 'both' }));
    });
    const principal = animaciones[0];
    const fin = () => {
      if (destino) {
        destino.classList.remove('pulso');
        void destino.offsetWidth;
        destino.classList.add('pulso');
        setTimeout(() => destino.classList.remove('pulso'), 600);
      }
      window.dispatchEvent(new CustomEvent('rn-rosa-llego'));
      onFin();
    };
    if (principal && principal.finished) principal.finished.then(fin).catch(() => {});
    else fin();
    return () => animaciones.forEach((a) => a.cancel());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <div key={i} ref={(el) => (refs.current[i] = el)} className="rosa-vuela" style={{ opacity: i === 0 ? 1 : 0 }}>
          <RosaSVG />
        </div>
      ))}
    </>
  );
}

/** Capa que dibuja las rosas en vuelo (se pueden encadenar varias sin pisarse). */
export function RosasVoladoras() {
  const [rosas, setRosas] = useState([]);
  useEffect(() => {
    const alLanzar = (e) => setRosas((l) => [...l.slice(-5), e.detail]);
    window.addEventListener('rn-rosa', alLanzar);
    return () => window.removeEventListener('rn-rosa', alLanzar);
  }, []);
  return (
    <div className="rosas-capa" aria-hidden="true">
      {rosas.map((r) => (
        <RosaVuela key={r.id} x={r.x} y={r.y} onFin={() => setRosas((l) => l.filter((q) => q.id !== r.id))} />
      ))}
    </div>
  );
}
