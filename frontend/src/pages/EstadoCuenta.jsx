import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { Barra } from '../components/Layout';
import { Aviso } from '../components/Comunes';

/**
 * Estado de cuenta de un cliente, con el formato de la planilla de papel:
 * fecha, prenda, descripción, color, forma de pago, importe, pago y saldo.
 * Se imprime o se guarda como PDF desde el navegador.
 */
const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '');
const dinero = (n) => (n ? plata(n) : '');

function numeroWhatsapp(tel) {
  let d = String(tel || '').replace(/\D/g, '').replace(/^0/, '');
  if (d.length === 10) d = `549${d}`;
  return d.length >= 11 ? d : null;
}

export default function EstadoCuenta() {
  const { slug, id } = useParams();
  const [e, setE] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api(`/clientes/${id}/estado-cuenta`).then(setE).catch((x) => setError(x.message));
  }, [id]);

  const whatsapp = e && numeroWhatsapp(e.cliente.telefono);
  const mensaje =
    e &&
    `Hola ${e.cliente.nombre.split(' ')[0]}, te pasamos tu estado de cuenta de ${e.comercio.nombre}: ${e.saldo > 0.009 ? `tenés un saldo de ${plata(e.saldo)}${e.venceEl ? ` (vence el ${fecha(e.venceEl)})` : ''}` : 'estás al día'}. ¡Gracias!`;

  return (
    <>
      <Barra
        titulo="Estado de cuenta"
        atras={`/c/${slug}/clientes/${id}`}
        acciones={
          e && (
            <button type="button" className="btn btn--chico btn--primario" onClick={() => window.print()}>
              Imprimir / PDF
            </button>
          )
        }
      />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <Aviso>{error}</Aviso>
        {!e && !error && <div className="cargando">Cargando…</div>}
        {e && (
          <>
            <article className="estado tarjeta">
              <header className="estado__cab">
                <div>
                  <h1 className="estado__comercio">{e.comercio.nombre}</h1>
                  {e.comercio.direccion && <div>{e.comercio.direccion}</div>}
                  {e.comercio.telefono && <div>Tel.: {e.comercio.telefono}</div>}
                </div>
                <div className="estado__cliente">
                  <div className="muy-tenue">Estado de cuenta para</div>
                  <strong>{e.cliente.nombre}</strong>
                  {e.cliente.telefono && <div>Tel.: {e.cliente.telefono}</div>}
                  <div>Fecha: {fecha(e.emitido)}</div>
                </div>
              </header>

              <div className="estado__tabla-marco">
                <table className="estado__tabla">
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th>Prenda</th>
                      <th>Descripción</th>
                      <th>Color</th>
                      <th>Forma de pago</th>
                      <th className="der">Importe</th>
                      <th className="der">Pago</th>
                      <th className="der">Saldo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {e.filas.length === 0 && (
                      <tr>
                        <td colSpan={8} className="muy-tenue" style={{ textAlign: 'center', padding: 18 }}>
                          Todavía no tiene movimientos.
                        </td>
                      </tr>
                    )}
                    {e.filas.map((f, i) => (
                      <tr key={i}>
                        <td>{fecha(f.fecha)}</td>
                        <td>{f.prenda}</td>
                        <td>{f.descripcion}</td>
                        <td>{f.color}</td>
                        <td>{f.formaPago}</td>
                        <td className="der num">{dinero(f.importe)}</td>
                        <td className="der num">{dinero(f.pago)}</td>
                        <td className="der num">{plata(f.saldo)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={5}>Total</td>
                      <td className="der num">{plata(e.totalImporte)}</td>
                      <td className="der num">{plata(e.totalPagado)}</td>
                      <td className="der num">{plata(e.saldo)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <footer className="estado__pie">
                <div className="estado__saldo">
                  {e.saldo > 0.009 ? 'Importe a pagar: ' : e.saldo < -0.009 ? 'Saldo a favor: ' : 'Cuenta al día'}
                  {Math.abs(e.saldo) > 0.009 && <strong className="num">{plata(Math.abs(e.saldo))}</strong>}
                </div>
                <div className="estado__condicion">
                  <strong>Condiciones:</strong> saldo a pagar en {e.plazoDias} días.
                  {e.saldo > 0.009 && e.venceEl && (
                    <span className={e.vencida ? 'texto-error' : ''}> {e.vencida ? 'Venció el' : 'Vence el'} {fecha(e.venceEl)}.</span>
                  )}
                </div>
              </footer>
            </article>

            {whatsapp && (
              <div className="botonera seccion no-imprimir">
                <a className="btn btn--whatsapp" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noreferrer">
                  Avisar por WhatsApp
                </a>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
