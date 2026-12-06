import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { fechaHora, plata } from '../lib/formato';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, Hoja, useTostada } from '../components/Comunes';

/**
 * Caja del día: se abre con el efectivo que hay, se anotan gastos y retiros,
 * y al cerrar se cuenta el efectivo y se compara con lo que debería haber.
 */
export default function Caja() {
  const { slug } = useParams();
  const { puede } = useSesion();
  const [caja, setCaja] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [hoja, setHoja] = useState(null); // 'abrir' | 'ingreso' | 'egreso' | 'cerrar'
  const [cerrada, setCerrada] = useState(null);
  const [error, setError] = useState(null);
  const [tostada, avisar] = useTostada();

  const cargar = () => {
    api('/caja').then(setCaja).catch((e) => setError(e.message));
    if (puede('manejar_caja')) api('/caja/historial').then(setHistorial).catch(() => {});
  };
  useEffect(cargar, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <Barra titulo="Caja" atras={`/c/${slug}/mas`} />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <Aviso>{error}</Aviso>
        {cerrada && (
          <div className={`aviso ${cerrada.diferencia === 0 ? 'aviso--ok' : 'aviso--info'}`}>
            <strong>Caja cerrada.</strong> Debía haber {plata(cerrada.esperado)} en efectivo y contaste {plata(cerrada.contado)}.{' '}
            {cerrada.diferencia === 0 ? '¡Coincide!' : cerrada.diferencia > 0 ? `Sobran ${plata(cerrada.diferencia)}.` : `Faltan ${plata(-cerrada.diferencia)}.`}
          </div>
        )}
        {!caja && !error && <div className="cargando">Cargando…</div>}

        {caja && !caja.abierta && (
          <div className="tarjeta">
            <h2>La caja está cerrada</h2>
            <p className="tenue">
              Abrila al empezar el día con el efectivo que hay para dar vuelto. Todo lo que se venda queda anotado en esta caja, y al cerrar te dice si el efectivo coincide.
            </p>
            {caja.ultimoCierre && <p className="muy-tenue">Último cierre: {fechaHora(caja.ultimoCierre.fecha)} con {plata(caja.ultimoCierre.contado)} en efectivo.</p>}
            {puede('manejar_caja') && (
              <button type="button" className="btn btn--acento btn--ancho btn--grande" onClick={() => setHoja('abrir')}>
                Abrir caja
              </button>
            )}
          </div>
        )}

        {caja?.abierta && (
          <>
            <div className="muy-tenue" style={{ marginBottom: 8 }}>
              Abierta {fechaHora(caja.abiertaEn)}
              {caja.abiertaPor && ` por ${caja.abiertaPor}`} con {plata(caja.montoInicial)}
            </div>
            <div className="cifras">
              <div className="cifra">
                <div className="cifra__valor">{plata(caja.efectivoEsperado)}</div>
                <div className="cifra__nombre">Efectivo que debería haber</div>
              </div>
              <div className="cifra">
                <div className="cifra__valor">{plata(caja.totalVentas)}</div>
                <div className="cifra__nombre">
                  Vendido ({caja.cantidadVentas} {caja.cantidadVentas === 1 ? 'venta' : 'ventas'})
                </div>
              </div>
              <div className="cifra">
                <div className="cifra__valor">{plata(caja.totalIngresos)}</div>
                <div className="cifra__nombre">Otras entradas</div>
              </div>
              <div className="cifra">
                <div className="cifra__valor">{plata(caja.totalEgresos)}</div>
                <div className="cifra__nombre">Salidas</div>
              </div>
            </div>

            <section className="seccion tarjeta">
              <h2>Por forma de pago</h2>
              {caja.porMedio.length === 0 ? (
                <p className="tenue">Todavía no hubo movimientos.</p>
              ) : (
                <dl className="cuentas">
                  {caja.porMedio.map((m) => (
                    <span key={m.medioPagoId} style={{ display: 'contents' }}>
                      <dt>
                        {m.medio}
                        {m.ingresos || m.egresos ? <span className="muy-tenue"> (ventas {plata(m.ventas)})</span> : null}
                      </dt>
                      <dd className="num">{plata(m.neto)}</dd>
                    </span>
                  ))}
                </dl>
              )}
            </section>

            {puede('manejar_caja') && (
              <div className="botonera seccion">
                <button type="button" className="btn" onClick={() => setHoja('egreso')}>
                  Anotar salida
                </button>
                <button type="button" className="btn" onClick={() => setHoja('ingreso')}>
                  Anotar entrada
                </button>
                <button type="button" className="btn btn--primario" style={{ flexBasis: '100%' }} onClick={() => setHoja('cerrar')}>
                  Cerrar caja
                </button>
              </div>
            )}

            {caja.movimientos.length > 0 && (
              <section className="seccion">
                <h2>Entradas y salidas</h2>
                <ul className="lista">
                  {caja.movimientos.map((m) => (
                    <li key={m.id}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div>{m.concepto}</div>
                        <div className="muy-tenue">
                          {fechaHora(m.fecha)} · {m.medio}
                          {m.usuario && ` · ${m.usuario}`}
                        </div>
                      </div>
                      <strong className={`num ${m.tipo === 'egreso' ? 'texto-error' : 'texto-ok'}`}>
                        {m.tipo === 'egreso' ? '−' : '+'} {plata(m.monto)}
                      </strong>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        {historial.length > 0 && (
          <section className="seccion">
            <h2>Cierres anteriores</h2>
            <ul className="lista tarjeta lista--tarjeta">
              {historial.map((c) => (
                <li key={c.id}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div>{fechaHora(c.cerradaEn)}</div>
                    <div className="muy-tenue">
                      {c.cantidadVentas ?? 0} ventas · {plata(c.totalVentas || 0)}
                      {c.cerradaPor && ` · ${c.cerradaPor}`}
                    </div>
                  </div>
                  <span className={`badge ${c.diferencia === 0 ? 'badge--ok' : c.diferencia > 0 ? 'badge--alerta' : 'badge--error'}`}>
                    {c.diferencia === 0 ? 'Justo' : c.diferencia > 0 ? `Sobró ${plata(c.diferencia)}` : `Faltó ${plata(-c.diferencia)}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {hoja === 'abrir' && (
        <HojaMonto
          titulo="Abrir caja"
          etiqueta="¿Cuánto efectivo hay ahora en la caja?"
          boton="Abrir caja"
          permitirCero
          onCerrar={() => setHoja(null)}
          onGuardar={async (monto) => {
            setCaja(await api('/caja/abrir', { metodo: 'POST', datos: { montoInicial: monto } }));
            setCerrada(null);
            setHoja(null);
            avisar('Caja abierta');
          }}
        />
      )}
      {(hoja === 'ingreso' || hoja === 'egreso') && (
        <HojaMovimiento
          tipo={hoja}
          onCerrar={() => setHoja(null)}
          onGuardar={async (datos) => {
            setCaja(await api('/caja/movimientos', { metodo: 'POST', datos: { ...datos, tipo: hoja } }));
            setHoja(null);
            avisar(hoja === 'egreso' ? 'Salida anotada' : 'Entrada anotada');
          }}
        />
      )}
      {hoja === 'cerrar' && (
        <HojaMonto
          titulo="Cerrar caja"
          etiqueta="Contá el efectivo: ¿cuánto hay?"
          ayuda={`Según el sistema debería haber ${plata(caja.efectivoEsperado)}. Contalo sin mirar este número para que el control sirva.`}
          boton="Cerrar caja"
          permitirCero
          conNotas
          onCerrar={() => setHoja(null)}
          onGuardar={async (monto, notas) => {
            const r = await api('/caja/cerrar', { metodo: 'POST', datos: { contado: monto, notas } });
            setCerrada(r);
            setHoja(null);
            cargar();
          }}
        />
      )}
      {tostada}
    </>
  );
}

function HojaMonto({ titulo, etiqueta, ayuda, boton, onCerrar, onGuardar, permitirCero, conNotas }) {
  const [monto, setMonto] = useState('');
  const [notas, setNotas] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const valido = monto !== '' && Number(monto) >= 0 && (permitirCero || Number(monto) > 0);
  return (
    <Hoja titulo={titulo} onCerrar={onCerrar} bloqueada={guardando}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setGuardando(true);
          setError(null);
          try {
            await onGuardar(Number(monto), notas || undefined);
          } catch (err) {
            setError(err.message);
            setGuardando(false);
          }
        }}
      >
        <label className="campo">
          <span>{etiqueta}</span>
          <input className="input input--precio num" type="number" inputMode="decimal" min="0" step="any" autoFocus value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="$ 0" />
        </label>
        {ayuda && <p className="muy-tenue" style={{ marginTop: -6 }}>{ayuda}</p>}
        {conNotas && (
          <label className="campo">
            <span>Nota (opcional)</span>
            <input className="input" maxLength={200} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej.: faltan $500, se pagó un flete" />
          </label>
        )}
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--acento btn--ancho btn--grande" disabled={!valido || guardando}>
          {guardando ? 'Guardando…' : boton}
        </button>
      </form>
    </Hoja>
  );
}

const CONCEPTOS = {
  egreso: ['Retiro de la dueña', 'Pago a proveedor', 'Gastos del local', 'Flete / envío', 'Sueldos'],
  ingreso: ['Aporte de efectivo', 'Cobro de deuda', 'Otro ingreso'],
};

function HojaMovimiento({ tipo, onCerrar, onGuardar }) {
  const [medios, setMedios] = useState([]);
  const [medio, setMedio] = useState(null);
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    api('/medios-pago').then((m) => {
      setMedios(m);
      setMedio((m.find((x) => x.esEfectivo) || m[0])?.id ?? null);
    });
  }, []);
  return (
    <Hoja titulo={tipo === 'egreso' ? 'Anotar salida de plata' : 'Anotar entrada de plata'} onCerrar={onCerrar} bloqueada={guardando}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setGuardando(true);
          setError(null);
          try {
            await onGuardar({ concepto, monto: Number(monto), medioPagoId: medio });
          } catch (err) {
            setError(err.message);
            setGuardando(false);
          }
        }}
      >
        <label className="campo">
          <span>Monto</span>
          <input className="input input--precio num" type="number" inputMode="decimal" min="0" step="any" autoFocus value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="$ 0" />
        </label>
        <div className="campo">
          <span>¿De qué es?</span>
          <div className="chips">
            {CONCEPTOS[tipo].map((c) => (
              <Chip key={c} activo={concepto === c} onClick={() => setConcepto(c)}>
                {c}
              </Chip>
            ))}
          </div>
          <input className="input" maxLength={160} value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="O escribilo" />
        </div>
        <div className="campo">
          <span>{tipo === 'egreso' ? 'Sale de' : 'Entra en'}</span>
          <div className="chips">
            {medios.map((m) => (
              <Chip key={m.id} activo={medio === m.id} onClick={() => setMedio(m.id)}>
                {m.nombre}
              </Chip>
            ))}
          </div>
        </div>
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--acento btn--ancho btn--grande" disabled={!(Number(monto) > 0) || !concepto.trim() || !medio || guardando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </form>
    </Hoja>
  );
}
