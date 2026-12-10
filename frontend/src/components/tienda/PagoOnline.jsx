import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { plata } from '../../lib/formato';

/** Cartel de "Finalizar pedido": cómo se puede pagar lo que se compra en la tienda. */
export default function PagoOnline() {
  return (
    <section className="pago" aria-labelledby="pago-titulo">
      <h2 id="pago-titulo">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3 2 20.5h20L12 3Z" /><path d="M12 10v4.5M12 17.6v.1" /></svg>
        Importante: cómo pagar
      </h2>
      <p>De forma online <strong>solamente se paga por transferencia</strong>: tocá <strong>“Pagar con transferencia”</strong>.</p>
      <p>Para cualquier otro medio de pago hay que <strong>acercarse al local</strong>: tocá <strong>“Reservar productos”</strong>.</p>
      <p className="pago__nota">Estamos trabajando para sumar otros medios de pago en la tienda online.</p>

      <details className="pago__pasos">
        <summary>¿Cómo hacer para pagar online?</summary>
        <ol>
          <li>Completá tus datos y tocá “Pagar con transferencia”.</li>
          <li>Te mostramos un alias: transferí el total desde tu banco o billetera virtual.</li>
          <li>Tocá “Ya transferí” y vas a ver el ticket de tu pedido.</li>
          <li>Tocá “Avisar al local” y mandanos el comprobante por WhatsApp.</li>
          <li>Cuando confirmemos que llegó, pasá a retirar tus prendas.</li>
        </ol>
      </details>
    </section>
  );
}

/** Ventana con el alias que le tocó a este pedido. */
export function VentanaAlias({ pedido, comercio, onListo, onCerrar }) {
  const [copiado, setCopiado] = useState(false);
  const alias = pedido.aliasPago;
  const copiar = () => navigator.clipboard?.writeText(alias).then(() => setCopiado(true)).catch(() => {});
  useEffect(() => {
    const alto = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const tecla = (e) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', tecla);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = alto;
    };
  }, [onCerrar]);
  // En el body: dentro de una pantalla animada, "fixed" se achica al tamaño de esa pantalla.
  return createPortal(
    <div className="confirma-fondo">
      <div className="confirma alias" role="dialog" aria-modal="true" aria-labelledby="alias-titulo">
        <h2 id="alias-titulo" className="confirma__titulo">Transferí {plata(pedido.total)}</h2>
        {alias ? (
          <>
            <p className="confirma__texto">A este alias:</p>
            <div className="alias__caja">
              <strong>{alias}</strong>
              <button type="button" onClick={copiar}>{copiado ? 'Copiado ✓' : 'Copiar'}</button>
            </div>
          </>
        ) : (
          <p className="confirma__texto">Te pasamos el alias por WhatsApp{comercio?.nombre ? ` desde ${comercio.nombre}` : ''}: tocá “Seguir” y después “Avisar al local”.</p>
        )}
        <p className="confirma__texto">Apartamos tus prendas con el pedido N° {pedido.numero}.</p>
        <div className="confirma__botones">
          <button type="button" className="btn btn--grande" onClick={onCerrar}>Volver</button>
          <button type="button" className="btn btn--primario btn--grande" onClick={onListo} autoFocus>{alias ? 'Ya transferí' : 'Seguir'}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
