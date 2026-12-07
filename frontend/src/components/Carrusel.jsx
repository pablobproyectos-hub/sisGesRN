import { useState } from 'react';
import { IconoPercha } from './Iconos';

/** Fotos deslizables con puntitos que marcan cuál se ve. Recibe las direcciones de las fotos. */
export default function Carrusel({ urls, alt = '' }) {
  const [actual, setActual] = useState(0);
  if (!urls.length) return <div className="sin-foto"><IconoPercha /><span>Sin foto</span></div>;
  const alDeslizar = (e) => {
    const el = e.currentTarget;
    const ancho = el.firstChild?.getBoundingClientRect().width || el.clientWidth;
    setActual(Math.min(urls.length - 1, Math.round(el.scrollLeft / (ancho + 8))));
  };
  return (
    <div className="ficha-fotos">
      <div className={`carrusel${urls.length === 1 ? ' carrusel--sola' : ''}`} onScroll={alDeslizar}>
        {urls.map((u) => (
          <img key={u} src={u} alt={alt} />
        ))}
      </div>
      {urls.length > 1 && (
        <div className="puntitos" aria-hidden="true">
          {urls.map((u, i) => (
            <span key={u} className={i === actual ? 'activo' : undefined} />
          ))}
        </div>
      )}
    </div>
  );
}
