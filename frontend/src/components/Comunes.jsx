import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { IconoCerrar } from './Iconos';

/** Hoja que sube desde abajo (modal). Cierra con Escape o tocando afuera. */
export function Hoja({ titulo, onCerrar, children, bloqueada = false }) {
  const ref = useRef(null);
  const refCerrar = useRef(onCerrar);
  refCerrar.current = onCerrar;
  const refBloq = useRef(bloqueada);
  refBloq.current = bloqueada;
  useEffect(() => {
    const previo = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const panel = ref.current;
    if (!panel.contains(document.activeElement)) panel.focus();
    const tecla = (e) => {
      if (e.key === 'Escape' && !refBloq.current) refCerrar.current?.();
    };
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = overflow;
      if (previo && document.contains(previo)) previo.focus?.();
    };
  }, []);
  return createPortal(
    <div className="hoja-fondo" onClick={(e) => e.target === e.currentTarget && !bloqueada && onCerrar?.()}>
      <div className="hoja" role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} ref={ref}>
        <div className="hoja__agarre" />
        <div className="hoja__titulo">
          <h2>{titulo}</h2>
          <button type="button" className="icono-btn" onClick={onCerrar} aria-label="Cerrar" disabled={bloqueada}>
            <IconoCerrar />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}

/** Mensaje corto que desaparece solo. */
export function useTostada() {
  const [texto, setTexto] = useState(null);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const mostrar = (t) => {
    clearTimeout(timer.current);
    setTexto(t);
    timer.current = setTimeout(() => setTexto(null), 2600);
  };
  const nodo = texto ? (
    <div className="tostada" role="status">
      {texto}
    </div>
  ) : null;
  return [nodo, mostrar];
}

/** Entrada numérica con botones − y +. */
export function Paso({ valor, onCambiar, min = 0, max = 9999, etiqueta }) {
  const n = Number(valor) || 0;
  return (
    <div className={`paso${n > 0 ? ' paso--lleno' : ''}`}>
      <button type="button" onClick={() => onCambiar(Math.max(min, n - 1))} aria-label={`Restar ${etiqueta || ''}`}>
        −
      </button>
      <input
        type="number"
        inputMode="numeric"
        value={valor === 0 ? '' : valor}
        placeholder="0"
        aria-label={etiqueta}
        onChange={(e) => {
          const v = e.target.value === '' ? 0 : Math.max(min, Math.min(max, parseInt(e.target.value, 10) || 0));
          onCambiar(v);
        }}
        onFocus={(e) => e.target.select()}
      />
      <button type="button" onClick={() => onCambiar(Math.min(max, n + 1))} aria-label={`Sumar ${etiqueta || ''}`}>
        +
      </button>
    </div>
  );
}

export function Chip({ activo, onClick, children, cuenta, disabled, muestra, claseExtra }) {
  return (
    <button type="button" className={`chip${claseExtra ? ` ${claseExtra}` : ''}`} aria-pressed={Boolean(activo)} onClick={onClick} disabled={disabled}>
      {muestra && <span className="muestra" style={{ background: muestra }} />}
      {children}
      {cuenta !== undefined && <span className="chip__cuenta">{cuenta}</span>}
    </button>
  );
}

export function Aviso({ tipo = 'error', children }) {
  if (!children) return null;
  return (
    <div className={`aviso aviso--${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** Estado vacío: ícono, título, texto corto y (opcional) una acción. */
export function EstadoVacio({ icono, titulo, children, accion }) {
  return (
    <div className="vacio vacio--ilustrado">
      <span className="vacio__icono">{icono}</span>
      <h2 className="vacio__titulo">{titulo}</h2>
      {children && <p className="vacio__texto">{children}</p>}
      {accion}
    </div>
  );
}

export function BadgeStock({ stock }) {
  if (stock <= 0) return <span className="badge badge--error">Sin stock</span>;
  if (stock <= 2) return <span className="badge badge--alerta">Quedan {stock}</span>;
  return <span className="badge badge--ok">{stock} en stock</span>;
}
