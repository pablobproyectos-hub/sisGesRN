import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

/**
 * Confirmación propia (en lugar del cuadro del navegador): mismo estilo en la tienda y el panel.
 * Foco atrapado, Esc o tocar afuera cancelan, el botón principal es la acción.
 */
export default function ConfirmarModal({ titulo, texto, confirmar = 'Confirmar', cancelar = 'Volver', onConfirmar, onCerrar, cargando = false, icono = null }) {
  const raiz = useRef(null);
  useEffect(() => {
    const previo = document.activeElement;
    const alto = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    raiz.current?.querySelector('[data-inicial]')?.focus();
    const tecla = (e) => {
      if (e.key === 'Escape' && !cargando) return onCerrar();
      if (e.key !== 'Tab') return;
      const foco = raiz.current.querySelectorAll('button:not([disabled])');
      if (!foco.length) return;
      const [primero, ultimo] = [foco[0], foco[foco.length - 1]];
      if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    };
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = alto;
      previo && previo.focus && previo.focus();
    };
  }, [onCerrar, cargando]);
  // En el body: dentro de una pantalla animada, "fixed" se achica al tamaño de esa pantalla y el fondo queda cortado.
  return createPortal(
    <div className="confirma-fondo" onMouseDown={(e) => e.target === e.currentTarget && !cargando && onCerrar()}>
      <div className="confirma" role="alertdialog" aria-modal="true" aria-labelledby="confirma-titulo" aria-describedby="confirma-texto" ref={raiz}>
        {icono && <div className="confirma__icono">{icono}</div>}
        <h2 id="confirma-titulo" className="confirma__titulo">{titulo}</h2>
        <p id="confirma-texto" className="confirma__texto">{texto}</p>
        <div className="confirma__botones">
          <button type="button" className="btn btn--grande" onClick={onCerrar} disabled={cargando} data-inicial>{cancelar}</button>
          <button type="button" className="btn btn--primario btn--grande" onClick={onConfirmar} disabled={cargando}>{cargando ? 'Un momento…' : confirmar}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
