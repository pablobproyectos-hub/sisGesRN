import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/** Panel que entra desde un costado (menú y filtros). Cierra con Escape, con la cruz o tocando afuera. */
export default function PanelLateral({ lado = 'izq', titulo, onCerrar, children, className = '' }) {
  const ref = useRef(null);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;
  useEffect(() => {
    const previo = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current.focus();
    const tecla = (e) => {
      if (e.key === 'Escape') cerrar.current();
      if (e.key !== 'Tab') return;
      const focos = [...ref.current.querySelectorAll('a[href], button:not([disabled]), input')];
      if (!focos.length) return;
      const primero = focos[0];
      const ultimo = focos[focos.length - 1];
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === ref.current)) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    };
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = overflow;
      if (previo && document.contains(previo)) previo.focus?.();
    };
  }, []);
  return createPortal(
    <div className={`z-fondo z-fondo--${lado}`} onClick={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className={`z-panel ${className}`} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} ref={ref}>
        <button type="button" className="z-cruz" onClick={onCerrar} aria-label="Cerrar" />
        {children}
      </div>
    </div>,
    document.body
  );
}
