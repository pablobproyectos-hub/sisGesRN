import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { fechaHora, plata } from '../lib/formato';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, Hoja, useTostada } from '../components/Comunes';

/**
 * Caja del día. Se abre sola con la primera venta (arranca con lo que quedó
 * del cierre anterior), se anotan gastos y retiros, y al cerrar contar el
 * efectivo es opcional. Si nadie la cierra, se cierra sola al día siguiente.
 */
export default function Caja() {
  const { slug } = useParams();
  const { puede } = useSesion();
  const [caja, setCaja] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [hoja, setHoja] = useState(null); // 'ingreso' | 'egreso' | 'cerrar'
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
      <main className="contenido contenido--columnas" style={{ paddingTop: 14 }}>
        <Aviso>{error}</Aviso>
        {cerrada && (
          <div className={`aviso ${cerrada.diferencia === null || cerrada.diferencia === 0 ? 'aviso--ok' : 'aviso--info'}`}>
            <strong>Caja cerrada.</strong>{' '}
            {cerrada.contado === null
              ? `Según el sistema había ${plata(cerrada.esperado)} en efectivo.`
              : `Debía haber ${plata(cerrada.esperado)} en efectivo y contaste ${plata(cerrada.contado)}. ${
                  cerrada.diferencia === 0 ? '¡Coincide!' : cerrada.diferencia > 0 ? `Sobran ${plata(cerrada.diferencia)}.` : `Faltan ${plata(-cerrada.diferencia)}.`
                }`}{' '}
            {cerrada.retirado > 0 && `Te llevás ${plata(cerrada.retirado)}. `}
            Quedan {plata(cerrada.queda)} para mañana.
          </div>
        )}
        {!caja && !error && <div className="cargando">Cargando…</div>}

        {caja && !caja.abierta && (
          <div className="tarjeta">
            <h2>Todavía no hubo movimientos hoy</h2>
            <p className="tenue">
              No hace falta abrirla: la caja se abre sola con la primera venta del día y arranca con <strong>{plata(caja.arrancaCon)}</strong> en efectivo (lo que quedó en el último cierre).
            </p>
            {caja.ultimoCierre && (
              <p className="muy-tenue" style={{ marginBottom: 0 }}>
                Último cierre: {fechaHora(caja.ultimoCierre.fecha)}
                {caja.ultimoCierre.automatica ? ' (se cerró sola)' : ''}
              </p>
            )}
          </div>
        )}

        {caja?.abierta && (
          <>
            <div className="muy-tenue" style={{ marginBottom: 8 }}>
              {caja.abiertaSola ? 'Se abrió sola' : 'Abierta'} {fechaHora(caja.abiertaEn)}
              {caja.abiertaPor && ` ${caja.abiertaSola ? 'con una venta de' : 'por'} ${caja.abiertaPor}`} · arrancó con {plata(caja.montoInicial)}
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
                        {m.esCuentaCorriente && <span className="muy-tenue"> (fiado, no es plata)</span>}
                        {!m.esCuentaCorriente && (m.ingresos || m.egresos) ? <span className="muy-tenue"> (ventas {plata(m.ventas)})</span> : null}
                      </dt>
                      <dd className="num">{plata(m.neto)}</dd>
                    </span>
                  ))}
                </dl>
              )}
            </section>

            {caja.porCuenta.length > 0 && (
              <section className="seccion tarjeta">
                <h2>Transferencias por cuenta</h2>
                <dl className="cuentas">
                  {caja.porCuenta.map((c) => (
                    <span key={c.cuentaId} style={{ display: 'contents' }}>
                      <dt>{c.cuenta}</dt>
                      <dd className="num">{plata(c.monto)}</dd>
                    </span>
                  ))}
                </dl>
              </section>
            )}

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
                          {m.cuenta && ` (${m.cuenta})`}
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
                    <div className="muy-tenue">
                      {c.retirado > 0 && `Se retiró ${plata(c.retirado)} · `}
                      {c.queda !== null && `Quedó ${plata(c.queda)}`}
                    </div>
                  </div>
                  {c.diferencia === null ? (
                    <span className="badge">{c.cerradaSola ? 'Se cerró sola' : 'Sin contar'}</span>
                  ) : (
                    <span className={`badge ${c.diferencia === 0 ? 'badge--ok' : c.diferencia > 0 ? 'badge--alerta' : 'badge--error'}`}>
                      {c.diferencia === 0 ? 'Justo' : c.diferencia > 0 ? `Sobró ${plata(c.diferencia)}` : `Faltó ${plata(-c.diferencia)}`}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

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
        <HojaCerrar
          esperado={caja.efectivoEsperado}
          onCerrar={() => setHoja(null)}
          onGuardar={async (datos) => {
            const r = await api('/caja/cerrar', { metodo: 'POST', datos });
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

/**
 * Cerrar el día. Contar el efectivo es opcional (si no, se toma lo que calcula
 * el sistema). Se anota cuánto efectivo se lleva; el resto queda para mañana.
 */
function HojaCerrar({ esperado, onCerrar, onGuardar }) {
  const [contar, setContar] = useState(false);
  const [contado, setContado] = useState('');
  const [retirado, setRetirado] = useState('');
  const [notas, setNotas] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const hay = contar && contado !== '' ? Number(contado) : esperado;
  const queda = Math.max(0, hay - (Number(retirado) || 0));
  const valido = (!contar || (contado !== '' && Number(contado) >= 0)) && (Number(retirado) || 0) >= 0 && (Number(retirado) || 0) <= Math.max(hay, 0);
  return (
    <Hoja titulo="Cerrar la caja del día" onCerrar={onCerrar} bloqueada={guardando}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setGuardando(true);
          setError(null);
          try {
            await onGuardar({ contado: contar ? Number(contado) : undefined, retirado: Number(retirado) || undefined, notas: notas || undefined });
          } catch (err) {
            setError(err.message);
            setGuardando(false);
          }
        }}
      >
        <label className="interruptor" style={{ padding: '4px 0 12px' }}>
          <span>
            Quiero contar el efectivo
            <span className="muy-tenue" style={{ display: 'block', fontSize: '0.85rem' }}>
              Opcional. Sirve para saber si falta o sobra plata.
            </span>
          </span>
          <input type="checkbox" checked={contar} onChange={(e) => setContar(e.target.checked)} />
        </label>
        {contar ? (
          <label className="campo">
            <span>¿Cuánto efectivo hay?</span>
            <input className="input input--precio num" type="number" inputMode="decimal" min="0" step="any" autoFocus value={contado} onChange={(e) => setContado(e.target.value)} placeholder="$ 0" />
            <span className="muy-tenue" style={{ fontSize: '0.85rem' }}>Contalo sin mirar lo que dice el sistema, así el control sirve.</span>
          </label>
        ) : (
          <p className="tenue">
            Según el sistema hay <strong>{plata(esperado)}</strong> en efectivo.
          </p>
        )}
        <label className="campo">
          <span>¿Cuánto efectivo te llevás? (opcional)</span>
          <input className="input input--precio num" type="number" inputMode="decimal" min="0" step="any" value={retirado} onChange={(e) => setRetirado(e.target.value)} placeholder="$ 0" />
        </label>
        <div className="chips" style={{ marginTop: -6, marginBottom: 12 }}>
          <Chip activo={!Number(retirado)} onClick={() => setRetirado('')}>
            Nada
          </Chip>
          {hay > 0 && (
            <Chip activo={Number(retirado) === hay} onClick={() => setRetirado(String(hay))}>
              Todo ({plata(hay)})
            </Chip>
          )}
        </div>
        <div className="total-grande">
          <span>Queda para mañana</span>
          <span className="num">{plata(queda)}</span>
        </div>
        <label className="campo" style={{ marginTop: 12 }}>
          <span>Nota (opcional)</span>
          <input className="input" maxLength={200} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej.: faltan $500, se pagó un flete" />
        </label>
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--acento btn--ancho btn--grande" disabled={!valido || guardando}>
          {guardando ? 'Guardando…' : 'Cerrar caja'}
        </button>
      </form>
    </Hoja>
  );
}

const CONCEPTOS = {
  egreso: ['Retiro de la dueña', 'Pago a proveedor', 'Gastos del local', 'Flete / envío', 'Sueldos'],
  ingreso: ['Aporte de efectivo', 'Otro ingreso'],
};

function HojaMovimiento({ tipo, onCerrar, onGuardar }) {
  const [medios, setMedios] = useState([]);
  const [medio, setMedio] = useState(null);
  const [cuentas, setCuentas] = useState([]);
  const [cuenta, setCuenta] = useState(null);
  const [concepto, setConcepto] = useState('');
  const [monto, setMonto] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  useEffect(() => {
    api('/medios-pago').then((m) => {
      const plataReal = m.filter((x) => !x.esCuentaCorriente);
      setMedios(plataReal);
      setMedio((plataReal.find((x) => x.esEfectivo) || plataReal[0])?.id ?? null);
    });
    api('/cuentas-destino').then(setCuentas).catch(() => {});
  }, []);
  const pideCuenta = tipo === 'ingreso' && Boolean(medios.find((m) => m.id === medio)?.pideCuenta) && cuentas.length > 0;
  return (
    <Hoja titulo={tipo === 'egreso' ? 'Anotar salida de plata' : 'Anotar entrada de plata'} onCerrar={onCerrar} bloqueada={guardando}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setGuardando(true);
          setError(null);
          try {
            await onGuardar({ concepto, monto: Number(monto), medioPagoId: medio, cuentaDestinoId: pideCuenta ? cuenta : undefined });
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
        {pideCuenta && (
          <div className="campo">
            <span>¿A qué cuenta llegó?</span>
            <div className="chips">
              {cuentas.map((c) => (
                <Chip key={c.id} activo={cuenta === c.id} onClick={() => setCuenta(c.id)}>
                  {c.nombre}
                </Chip>
              ))}
            </div>
          </div>
        )}
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--acento btn--ancho btn--grande" disabled={!(Number(monto) > 0) || !concepto.trim() || !medio || (pideCuenta && !cuenta) || guardando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </form>
    </Hoja>
  );
}
