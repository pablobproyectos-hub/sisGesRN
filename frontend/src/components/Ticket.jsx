import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { fechaHora, plata } from '../lib/formato';
import Logo, { CONTACTO } from './Logo';

const ESTADOS = {
  pendiente: 'Pendiente de pago',
  pagado: 'Pagado',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
  vencido: 'Vencido',
};

/** Código de barras decorativo y estable (sale del número de pedido y el código del ticket). */
function CodigoBarras({ texto }) {
  const barras = [];
  let x = 0;
  for (const ch of texto) {
    const n = ch.charCodeAt(0);
    for (let b = 0; b < 4; b++) {
      const ancho = 1 + ((n >> (b * 2)) & 3);
      if (b % 2 === 0) barras.push(<rect key={`${x}`} x={x} y="0" width={ancho} height="40" />);
      x += ancho;
    }
    x += 2;
  }
  return (
    <svg viewBox={`0 0 ${x} 40`} preserveAspectRatio="none" className="ticket__barras" aria-hidden="true" fill="#0a0a0a">
      {barras}
    </svg>
  );
}

const Punteado = ({ children, valor, fuerte }) => (
  <div className={`ticket__fila${fuerte ? ' ticket__fila--fuerte' : ''}`}>
    <span>{children}</span>
    <span className="ticket__puntos" aria-hidden="true" />
    <span className="num">{valor}</span>
  </div>
);

/**
 * Ticket del pedido: tipografía monoespaciada, líneas punteadas, ítems con puntos guía.
 * Usa los datos reales del pedido que devuelve el servidor. Cada prenda lleva a su producto.
 */
export default function Ticket({ pedido, slug, alIr, grande = false }) {
  const url = `${window.location.origin}/pedido/${pedido.token}`;
  return (
    <article className={`ticket${grande ? ' ticket--grande' : ''}`} aria-label={`Ticket del pedido ${pedido.numero}`}>
      <header className="ticket__cabeza">
        <Logo invertido completo className="ticket__logo" />
        <h2 className="ticket__titulo">TU PEDIDO</h2>
        <p className="ticket__sub">N° {String(pedido.numero).padStart(5, '0')} · {fechaHora(pedido.fecha)}</p>
        <p className={`ticket__estado ticket__estado--${pedido.estado}`}>{ESTADOS[pedido.estado] || pedido.estado}</p>
      </header>
      <hr className="ticket__linea" />
      <p className="ticket__cliente">Para: <strong>{pedido.cliente.nombre}</strong>{pedido.cliente.dni && ` · DNI ${pedido.cliente.dni}`}</p>
      <ul className="ticket__items">
        {pedido.items.map((i) => (
          <li key={i.codigo}>
            <Link to={`/p/${i.codigoModelo}`} onClick={alIr} className="ticket__item">
              {i.foto ? <img src={i.foto} alt="" className="ticket__mini" /> : <span className="ticket__mini ticket__mini--vacia" />}
              <span className="ticket__item-texto">
                <Punteado valor={plata(i.subtotal)}>{i.descripcion}</Punteado>
                <span className="ticket__detalle">{[i.talle && `Talle ${i.talle}`, i.color, `${i.cantidad} × ${plata(i.precioUnitario)}`].filter(Boolean).join(' · ')}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <hr className="ticket__linea" />
      <Punteado valor={plata(pedido.subtotal)}>Subtotal</Punteado>
      {pedido.recargo > 0 && <Punteado valor={plata(pedido.recargo)}>Recargo</Punteado>}
      <Punteado fuerte valor={plata(pedido.total)}>TOTAL</Punteado>
      <hr className="ticket__linea" />
      <p className="ticket__pago">Pago: {pedido.medioPago === 'mercadopago' ? 'Mercado Pago' : pedido.medioPago === 'transferencia' ? `transferencia${pedido.aliasPago ? ` al alias ${pedido.aliasPago}` : ''}` : pedido.medioPago === 'local' ? 'en el local' : 'transferencia o en el local'}</p>
      {pedido.estado === 'pendiente' && pedido.venceEn && <p className="ticket__pago">Guardamos tus prendas hasta el {fechaHora(pedido.venceEn)}.</p>}
      <hr className="ticket__linea" />
      <div className="ticket__local">
        <strong>ROSA NEGRA</strong>
        <span>{CONTACTO.direccion}</span>
        <span>@{CONTACTO.instagram}</span>
        <span>WhatsApp {CONTACTO.whatsapp}</span>
      </div>
      <CodigoBarras texto={`RN${String(pedido.numero).padStart(6, '0')}${pedido.token.slice(0, 8)}`} />
      <div className="ticket__qr">
        <QRCodeSVG value={url} size={96} level="M" />
      </div>
      <p className="ticket__gracias">gracias por tu <em>estilo</em></p>
    </article>
  );
}

/** Ticket ampliado a pantalla completa: foco atrapado, Esc cierra, se desplaza. */
export function TicketAmpliado({ pedido, slug, onCerrar }) {
  const raiz = useRef(null);
  useEffect(() => {
    const previo = document.activeElement;
    const alto = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    raiz.current?.focus();
    const tecla = (e) => {
      if (e.key === 'Escape') return onCerrar();
      if (e.key !== 'Tab') return;
      const foco = raiz.current.querySelectorAll('a[href], button:not([disabled])');
      if (!foco.length) return;
      const primero = foco[0];
      const ultimo = foco[foco.length - 1];
      if (e.shiftKey && (document.activeElement === primero || document.activeElement === raiz.current)) { e.preventDefault(); ultimo.focus(); }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    };
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = alto;
      previo && previo.focus && previo.focus();
    };
  }, [onCerrar]);
  return (
    <div className="ticket-modal" role="dialog" aria-modal="true" aria-label="Ticket ampliado" ref={raiz} tabIndex={-1}>
      <button type="button" className="ticket-modal__cerrar btn" onClick={onCerrar}>Cerrar ✕</button>
      <div className="ticket-modal__papel">
        <Ticket pedido={pedido} slug={slug} grande alIr={onCerrar} />
      </div>
    </div>
  );
}
