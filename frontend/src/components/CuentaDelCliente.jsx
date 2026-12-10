import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { Chip } from './Comunes';
import ElegirCliente from './ElegirCliente';

const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '');

/**
 * Qué pasa con la cuenta corriente cuando la venta no se paga completa:
 * primero se pregunta si el cliente ya tiene cuenta. Si la tiene, se la busca y se
 * le muestra su estado; si no, se la crea ahí mismo. `resto` es lo que va a quedar debiendo.
 */
export default function CuentaDelCliente({ cliente, onElegir, resto, devolver, sugerido }) {
  const [tiene, setTiene] = useState(null); // null | 'si' | 'no'
  const [estado, setEstado] = useState(null);
  const [sinPermiso, setSinPermiso] = useState(false);
  const [creado, setCreado] = useState(false);

  useEffect(() => {
    setEstado(null);
    setSinPermiso(false);
    if (!cliente) return undefined;
    let vigente = true;
    api(`/clientes/${cliente.id}/estado-cuenta`)
      .then((e) => vigente && setEstado(e))
      .catch(() => vigente && setSinPermiso(true));
    return () => {
      vigente = false;
    };
  }, [cliente]);

  const elegir = (c) => {
    if (c === null) setCreado(false);
    onElegir(c);
  };

  if (!cliente) {
    return (
      <div className="tarjeta" style={{ padding: '12px 14px' }}>
        <div className="etiqueta-campo" style={{ marginBottom: 8 }}>
          {devolver ? 'Se le descuenta de su cuenta corriente' : resto > 0 ? `Quedan ${plata(resto)} sin pagar: van a una cuenta corriente.` : '¿A qué cliente se le anota?'}
        </div>
        {tiene === null && (
          <>
            <div className="etiqueta-campo">¿El cliente ya tiene cuenta corriente?</div>
            <div className="botonera">
              <button type="button" className="btn btn--primario" onClick={() => setTiene('si')}>
                Sí, ya tiene
              </button>
              <button type="button" className="btn" onClick={() => setTiene('no')}>
                No, crearle una
              </button>
            </div>
          </>
        )}
        {tiene !== null && (
          <>
            <div className="chips" style={{ marginBottom: 10 }}>
              <Chip activo={tiene === 'si'} onClick={() => setTiene('si')}>
                Ya tiene cuenta
              </Chip>
              <Chip activo={tiene === 'no'} onClick={() => setTiene('no')}>
                Cliente nuevo
              </Chip>
            </div>
            <ElegirCliente
              key={tiene}
              cliente={null}
              iniciarNuevo={tiene === 'no'}
              sugerido={sugerido}
              onElegir={(c) => {
                setCreado(tiene === 'no');
                elegir(c);
              }}
            />
          </>
        )}
      </div>
    );
  }

  const saldoActual = estado ? estado.saldo : Number(cliente.saldo || 0);
  const nueva = creado && (!estado || estado.filas.length === 0);
  return (
    <div>
      <ElegirCliente cliente={cliente} onElegir={elegir} />
      <div className="tarjeta" style={{ padding: '10px 14px', marginTop: 8 }}>
        {nueva ? (
          <div>
            <strong>Cuenta nueva.</strong> {resto > 0 ? `Va a quedar debiendo ${plata(resto)}.` : ''}
          </div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <span className="muy-tenue">Debe ahora</span>
              <strong className={`num ${saldoActual > 0.009 ? 'texto-error' : ''}`}>{saldoActual > 0.009 ? plata(saldoActual) : saldoActual < -0.009 ? `A favor ${plata(-saldoActual)}` : 'Al día'}</strong>
            </div>
            {estado && estado.saldo > 0.009 && estado.venceEl && (
              <div className={estado.vencida ? 'texto-error' : 'muy-tenue'} style={{ fontSize: '0.85rem' }}>
                {estado.vencida ? 'Pasado de plazo: venció' : 'Vence'} el {fecha(estado.venceEl)}
              </div>
            )}
            {estado && estado.filas.length > 0 && (
              <ul className="lista" style={{ margin: '8px 0 0', fontSize: '0.85rem' }}>
                {estado.filas.slice(-4).map((f, i) => (
                  <li key={i} style={{ display: 'flex', gap: 8, justifyContent: 'space-between', padding: '4px 0' }}>
                    <span className="una-linea" style={{ flex: 1, minWidth: 0 }}>
                      {fecha(f.fecha)} · {f.prenda}
                      {f.color ? ` ${f.color}` : ''}
                    </span>
                    <span className="num muy-tenue">{f.pago > 0 && !f.importe ? `pagó ${plata(f.pago)}` : f.importe ? plata(f.importe) : ''}</span>
                  </li>
                ))}
              </ul>
            )}
            {sinPermiso && <div className="muy-tenue" style={{ fontSize: '0.85rem' }}>No tenés permiso para ver el detalle de la cuenta.</div>}
          </>
        )}
        {resto !== 0 && !devolver && (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--borde)' }}>
            <span>Con esta venta pasa a deber</span>
            <strong className="num">{plata(Math.max(0, saldoActual) + resto)}</strong>
          </div>
        )}
      </div>
    </div>
  );
}
