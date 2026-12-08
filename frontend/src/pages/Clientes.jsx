import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { fechaISO, plata } from '../lib/formato';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, Hoja, useTostada } from '../components/Comunes';
import { IconoBuscar, IconoCerrar, IconoEditar } from '../components/Iconos';

/**
 * Cuentas corrientes: clientes que compran fiado, cuánto deben, cuándo
 * pagaron por última vez, y la ficha con todos sus movimientos.
 */

/** dd/mm/aa */
function fecha(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function haceCuanto(iso) {
  if (!iso) return '';
  const dias = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  if (dias < 60) return `hace ${dias} días`;
  return `hace ${Math.round(dias / 30)} meses`;
}

function Segmentado({ opciones, valor, onCambiar }) {
  return (
    <div className="segmentado segmentado--chico">
      {opciones.map(([k, t]) => (
        <button key={k} type="button" aria-pressed={valor === k} onClick={() => onCambiar(k)}>
          {t}
        </button>
      ))}
    </div>
  );
}

function Saldo({ saldo, grande }) {
  const estilo = grande ? { fontSize: '1.8rem', fontWeight: 750 } : { fontWeight: 650 };
  if (saldo > 0.009) return <span className="num texto-error" style={estilo}>{plata(saldo)}</span>;
  if (saldo < -0.009) return <span className="num texto-ok" style={estilo}>A favor {plata(-saldo)}</span>;
  return <span className="num muy-tenue" style={estilo}>Al día</span>;
}

// --- Lista ------------------------------------------------------------------------------
export default function Clientes() {
  const { slug } = useParams();
  const navegar = useNavigate();
  const [texto, setTexto] = useState('');
  const [filtro, setFiltro] = useState('deben');
  const [orden, setOrden] = useState('deuda');
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [nuevo, setNuevo] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => {
      api('/clientes', { query: { buscar: texto.trim(), deben: filtro === 'deben' ? 1 : undefined, orden } })
        .then(setDatos)
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [texto, filtro, orden]);

  return (
    <>
      <Barra
        titulo="Cuentas corrientes"
        atras={`/panel`}
        acciones={
          <button type="button" className="btn btn--chico btn--primario" onClick={() => setNuevo(true)}>
            + Cliente
          </button>
        }
      />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <Aviso>{error}</Aviso>
        {datos && (
          <div className="cifras" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
            <div className="cifra">
              <div className="cifra__valor texto-error">{plata(datos.totalDeuda)}</div>
              <div className="cifra__nombre">Te deben en total</div>
            </div>
            <div className="cifra">
              <div className="cifra__valor">{datos.deudores}</div>
              <div className="cifra__nombre">{datos.deudores === 1 ? 'Cliente con deuda' : 'Clientes con deuda'}</div>
            </div>
          </div>
        )}

        <form className="buscador seccion" role="search" onSubmit={(e) => e.preventDefault()}>
          <IconoBuscar />
          <input className="input" type="search" placeholder="Nombre, DNI o teléfono" aria-label="Buscar cliente" value={texto} onChange={(e) => setTexto(e.target.value)} />
          {texto && (
            <button type="button" className="icono-btn" aria-label="Borrar búsqueda" onClick={() => setTexto('')}>
              <IconoCerrar />
            </button>
          )}
        </form>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
          <Segmentado opciones={[['deben', 'Deben'], ['todos', 'Todos']]} valor={filtro} onCambiar={setFiltro} />
          <Segmentado opciones={[['deuda', 'Más deuda'], ['antiguedad', 'Hace más que no pagan'], ['nombre', 'A–Z']]} valor={orden} onCambiar={setOrden} />
        </div>

        {!datos && !error && <div className="cargando">Cargando…</div>}
        {datos && datos.clientes.length === 0 && (
          <div className="vacio">
            {texto ? 'No encontramos ese cliente.' : filtro === 'deben' ? 'Nadie debe nada. 🎉' : 'Todavía no cargaste clientes.'}
          </div>
        )}
        {datos && datos.clientes.length > 0 && (
          <ul className="lista tarjeta lista--tarjeta seccion">
            {datos.clientes.map((c) => (
              <li key={c.id}>
                <button type="button" className="fila-boton" onClick={() => navegar(`/panel/clientes/${c.id}`)}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="una-linea" style={{ fontWeight: 600 }}>
                      {c.nombre}
                    </div>
                    <div className="muy-tenue una-linea">
                      {c.ultimoPago ? `Pagó ${plata(c.ultimoPago.monto)} ${haceCuanto(c.ultimoPago.fecha)}` : c.saldo > 0 ? `Nunca pagó · debe desde ${fecha(c.desde)}` : 'Sin pagos'}
                    </div>
                    {(c.telefono || c.dni) && <div className="muy-tenue una-linea">{[c.telefono, c.dni && `DNI ${c.dni}`].filter(Boolean).join(' · ')}</div>}
                  </div>
                  <Saldo saldo={c.saldo} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
      {nuevo && (
        <HojaDatos
          titulo="Cliente nuevo"
          onCerrar={() => setNuevo(false)}
          onGuardar={async (d) => {
            const c = await api('/clientes', { metodo: 'POST', datos: d });
            navegar(`/panel/clientes/${c.id}`);
          }}
        />
      )}
    </>
  );
}

// --- Ficha -------------------------------------------------------------------------------
const TIPOS = { compra: 'Compra', pago: 'Pago', ajuste: 'Ajuste', devolucion: 'Devolución', anulacion: 'Venta anulada' };

/** Número para WhatsApp: si es un celular argentino sin código de país, se le agrega 549. */
function numeroWhatsapp(tel) {
  let d = String(tel || '').replace(/\D/g, '').replace(/^0/, '');
  if (!d) return null;
  if (d.length === 10) d = `549${d}`;
  return d.length >= 11 ? d : null;
}

export function FichaCliente() {
  const { slug, id } = useParams();
  const { sesion } = useSesion();
  const [c, setC] = useState(null);
  const [error, setError] = useState(null);
  const [hoja, setHoja] = useState(null); // 'pago' | 'ajuste' | 'datos'
  const [tostada, avisar] = useTostada();

  useEffect(() => {
    api(`/clientes/${id}`).then(setC).catch((e) => setError(e.message));
  }, [id]);

  const whatsapp = c && numeroWhatsapp(c.telefono);
  const mensaje = c && `Hola ${c.nombre.split(' ')[0]}, te escribimos de ${sesion.comercio.nombre}. Te recordamos que tenés un saldo pendiente de ${plata(c.saldo)}. ¡Gracias!`;

  return (
    <>
      <Barra titulo={c ? c.nombre : 'Cliente'} atras={`/panel/clientes`} />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <Aviso>{error}</Aviso>
        {!c && !error && <div className="cargando">Cargando…</div>}
        {c && (
          <>
            <section className="tarjeta">
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="muy-tenue">{c.saldo > 0.009 ? 'Debe' : 'Saldo'}</div>
                  <Saldo saldo={c.saldo} grande />
                </div>
                <button type="button" className="icono-btn" aria-label="Editar datos del cliente" onClick={() => setHoja('datos')}>
                  <IconoEditar />
                </button>
              </div>
              <dl className="cuentas">
                {c.telefono && (
                  <>
                    <dt>Teléfono</dt>
                    <dd>
                      <a href={`tel:${c.telefono.replace(/[^\d+]/g, '')}`}>{c.telefono}</a>
                    </dd>
                  </>
                )}
                {c.dni && (
                  <>
                    <dt>DNI</dt>
                    <dd>{c.dni}</dd>
                  </>
                )}
                {c.saldo > 0.009 && c.venceEl && (
                  <>
                    <dt>{c.vencida ? 'Venció' : 'Vence'}</dt>
                    <dd className={c.vencida ? 'texto-error' : ''}>
                      {fecha(c.venceEl)} ({c.plazoDias} días){c.vencida ? ' · pasado de plazo' : ''}
                    </dd>
                  </>
                )}
                <dt>Compró a cuenta</dt>
                <dd className="num">{plata(c.totalComprado)}</dd>
                <dt>Pagó en total</dt>
                <dd className="num">{plata(c.totalPagado)}</dd>
                <dt>Último pago</dt>
                <dd>{c.ultimoPago ? `${plata(c.ultimoPago.monto)} el ${fecha(c.ultimoPago.fecha)}` : 'Nunca'}</dd>
              </dl>
              {c.notas && <p className="tenue" style={{ marginBottom: 0 }}>{c.notas}</p>}
            </section>

            <div className="botonera seccion">
              <button type="button" className="btn btn--acento btn--grande" style={{ flexBasis: '100%' }} onClick={() => setHoja('pago')}>
                Registrar pago
              </button>
              <Link className="btn" to={`/panel/clientes/${id}/estado`}>
                Estado de cuenta
              </Link>
              <button type="button" className="btn" onClick={() => setHoja('prenda')}>
                Cargar prenda
              </button>
              <button type="button" className="btn" onClick={() => setHoja('ajuste')}>
                Ajuste a mano
              </button>
              {whatsapp && c.saldo > 0.009 && (
                <a className="btn btn--whatsapp" href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(mensaje)}`} target="_blank" rel="noreferrer">
                  Recordar por WhatsApp
                </a>
              )}
            </div>

            <section className="seccion">
              <h2>Movimientos</h2>
              {c.movimientos.length === 0 ? (
                <p className="tenue">Todavía no tiene movimientos. Las ventas a cuenta corriente aparecen acá solas.</p>
              ) : (
                <ul className="lista tarjeta" style={{ padding: '0 14px' }}>
                  {c.movimientos.map((m) => (
                    <li key={m.id}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div>
                          {TIPOS[m.tipo] || m.tipo}
                          {m.concepto && m.concepto !== TIPOS[m.tipo] && <span className="muy-tenue"> · {m.concepto.replace(/^(Pago|Compra|Devolución) · /, '')}</span>}
                        </div>
                        <div className="muy-tenue">
                          {fecha(m.fecha)}
                          {m.medio && ` · ${m.medio}`}
                          {m.cuenta && ` (${m.cuenta})`}
                          {m.usuario && ` · ${m.usuario}`}
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <strong className={`num ${m.monto > 0 ? 'texto-error' : 'texto-ok'}`}>
                          {m.monto > 0 ? '+' : '−'} {plata(Math.abs(m.monto))}
                        </strong>
                        <div className="muy-tenue num" style={{ fontSize: '0.8rem' }}>
                          queda {plata(m.saldo)}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </main>

      {hoja === 'pago' && (
        <HojaPago
          cliente={c}
          onCerrar={() => setHoja(null)}
          onGuardar={async (d) => {
            setC(await api(`/clientes/${id}/pagos`, { metodo: 'POST', datos: d }));
            setHoja(null);
            avisar('Pago registrado (entró en la caja)');
          }}
        />
      )}
      {hoja === 'prenda' && (
        <HojaPrenda
          onCerrar={() => setHoja(null)}
          onGuardar={async (d) => {
            setC(await api(`/clientes/${id}/prendas`, { metodo: 'POST', datos: d }));
            setHoja(null);
            avisar('Prenda cargada');
          }}
        />
      )}
      {hoja === 'ajuste' && (
        <HojaAjuste
          onCerrar={() => setHoja(null)}
          onGuardar={async (d) => {
            setC(await api(`/clientes/${id}/ajustes`, { metodo: 'POST', datos: d }));
            setHoja(null);
            avisar('Ajuste guardado');
          }}
        />
      )}
      {hoja === 'datos' && (
        <HojaDatos
          titulo="Datos del cliente"
          inicial={c}
          onCerrar={() => setHoja(null)}
          onGuardar={async (d) => {
            setC(await api(`/clientes/${id}`, { metodo: 'PUT', datos: d }));
            setHoja(null);
            avisar('Datos guardados');
          }}
        />
      )}
      {tostada}
    </>
  );
}

/** Envuelve un formulario de hoja: maneja "guardando" y el error. */
function useEnvio(onGuardar) {
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const enviar = async (e, datos) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await onGuardar(datos);
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  };
  return { guardando, error, enviar };
}

function HojaPago({ cliente, onCerrar, onGuardar }) {
  const [medios, setMedios] = useState([]);
  const [cuentas, setCuentas] = useState([]);
  const [medio, setMedio] = useState(null);
  const [cuenta, setCuenta] = useState(null);
  const [monto, setMonto] = useState('');
  const [nota, setNota] = useState('');
  const { guardando, error, enviar } = useEnvio(onGuardar);
  useEffect(() => {
    api('/medios-pago').then((m) => {
      const plataReal = m.filter((x) => !x.esCuentaCorriente);
      setMedios(plataReal);
      setMedio((plataReal.find((x) => x.esEfectivo) || plataReal[0])?.id ?? null);
    });
    api('/cuentas-destino').then(setCuentas).catch(() => {});
  }, []);
  const elegido = medios.find((m) => m.id === medio);
  const pideCuenta = Boolean(elegido?.pideCuenta && cuentas.length);
  return (
    <Hoja titulo={`Pago de ${cliente.nombre}`} onCerrar={onCerrar} bloqueada={guardando}>
      <form onSubmit={(e) => enviar(e, { monto: Number(monto), medioPagoId: medio, cuentaDestinoId: pideCuenta ? cuenta : undefined, nota: nota || undefined })}>
        <label className="campo">
          <span>¿Cuánto paga?</span>
          <input className="input input--precio num" type="number" inputMode="decimal" min="0" step="any" autoFocus value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="$ 0" />
        </label>
        {cliente.saldo > 0 && (
          <div className="chips" style={{ marginTop: -6, marginBottom: 12 }}>
            <Chip activo={Number(monto) === cliente.saldo} onClick={() => setMonto(String(cliente.saldo))}>
              Todo ({plata(cliente.saldo)})
            </Chip>
          </div>
        )}
        <div className="campo">
          <span>¿Cómo paga?</span>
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
        <label className="campo">
          <span>Nota (opcional)</span>
          <input className="input" maxLength={100} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: cuota de diciembre" />
        </label>
        {Number(monto) > 0 && (
          <p className="muy-tenue" style={{ marginTop: -6 }}>
            {cliente.saldo - Number(monto) > 0.009
              ? `Después de este pago le quedan ${plata(cliente.saldo - Number(monto))}.`
              : cliente.saldo - Number(monto) < -0.009
                ? `Le quedan ${plata(Number(monto) - cliente.saldo)} a favor.`
                : 'Con este pago queda al día.'}
          </p>
        )}
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--acento btn--ancho btn--grande" disabled={!(Number(monto) > 0) || !medio || (pideCuenta && !cuenta) || guardando}>
          {guardando ? 'Guardando…' : pideCuenta && !cuenta ? 'Elegí a qué cuenta llegó' : `Registrar pago de ${plata(Number(monto) || 0)}`}
        </button>
      </form>
    </Hoja>
  );
}

function HojaPrenda({ onCerrar, onGuardar }) {
  const [medios, setMedios] = useState([]);
  const [cuentas, setCuentas] = useState([]);
  const [d, setD] = useState({ fecha: fechaISO(), prenda: '', descripcion: '', color: '', importe: '', pago: '' });
  const [medio, setMedio] = useState(null);
  const [cuenta, setCuenta] = useState(null);
  const { guardando, error, enviar } = useEnvio(onGuardar);
  useEffect(() => {
    api('/medios-pago').then((m) => {
      const reales = m.filter((x) => !x.esCuentaCorriente);
      setMedios(reales);
      setMedio((reales.find((x) => x.esEfectivo) || reales[0])?.id ?? null);
    });
    api('/cuentas-destino').then(setCuentas).catch(() => {});
  }, []);
  const importe = Number(d.importe) || 0;
  const pago = Number(d.pago) || 0;
  const esHoy = d.fecha === fechaISO();
  const elegido = medios.find((m) => m.id === medio);
  const pideCuenta = Boolean(pago > 0 && esHoy && elegido?.pideCuenta && cuentas.length);
  const campo = (clave, etiqueta, props = {}) => (
    <label className="campo">
      <span>{etiqueta}</span>
      <input className="input" value={d[clave]} onChange={(e) => setD({ ...d, [clave]: e.target.value })} {...props} />
    </label>
  );
  return (
    <Hoja titulo="Cargar prenda" onCerrar={onCerrar} bloqueada={guardando}>
      <form onSubmit={(e) => enviar(e, { ...d, importe, pago: pago || undefined, medioPagoId: pago > 0 ? medio : undefined, cuentaDestinoId: pideCuenta ? cuenta : undefined })}>
        {campo('fecha', 'Fecha', { type: 'date', max: fechaISO(), required: true })}
        {campo('prenda', 'Prenda', { maxLength: 80, required: true, autoFocus: true, placeholder: 'Ej.: Campera' })}
        {campo('descripcion', 'Descripción (opcional)', { maxLength: 160, placeholder: 'Ej.: cuero, talle L' })}
        {campo('color', 'Color (opcional)', { maxLength: 40 })}
        {campo('importe', 'Importe total', { type: 'number', inputMode: 'decimal', min: '0', step: 'any', className: 'input input--precio num', placeholder: '$ 0', required: true })}
        {campo('pago', 'Pagó en el momento (opcional)', { type: 'number', inputMode: 'decimal', min: '0', step: 'any', className: 'input num', placeholder: '$ 0' })}
        {pago > 0 && (
          <div className="campo">
            <span>¿Con qué pagó?</span>
            <div className="chips">
              {medios.map((m) => (
                <Chip key={m.id} activo={medio === m.id} onClick={() => setMedio(m.id)}>
                  {m.nombre}
                </Chip>
              ))}
            </div>
          </div>
        )}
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
        {importe > 0 && (
          <p className="muy-tenue" style={{ marginTop: -6 }}>
            {pago > importe
              ? 'El pago no puede ser mayor que el importe.'
              : `Queda debiendo ${plata(importe - pago)}. ${pago > 0 ? (esHoy ? 'Lo que pagó entra en la caja de hoy.' : 'Como la fecha es anterior, no se toca la caja.') : ''}`}
          </p>
        )}
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--primario btn--ancho btn--grande" disabled={!d.prenda.trim() || !(importe > 0) || pago > importe || (pago > 0 && !medio) || (pideCuenta && !cuenta) || guardando}>
          {guardando ? 'Guardando…' : 'Cargar prenda'}
        </button>
      </form>
    </Hoja>
  );
}

function HojaAjuste({ onCerrar, onGuardar }) {
  const [sentido, setSentido] = useState('sube');
  const [monto, setMonto] = useState('');
  const [concepto, setConcepto] = useState('');
  const [dia, setDia] = useState(fechaISO());
  const { guardando, error, enviar } = useEnvio(onGuardar);
  const conceptos = sentido === 'sube' ? ['Deuda anterior', 'Compra que no se anotó', 'Corrección'] : ['Corrección', 'Descuento', 'Pago que no se anotó'];
  return (
    <Hoja titulo="Ajuste a mano" onCerrar={onCerrar} bloqueada={guardando}>
      <p className="muy-tenue" style={{ marginTop: 0 }}>
        Para corregir un error o cargar una deuda que traía de antes. No mueve plata de la caja: si el cliente pagó, usá “Registrar pago”.
      </p>
      <form onSubmit={(e) => enviar(e, { monto: (sentido === 'sube' ? 1 : -1) * Number(monto), concepto, fecha: dia })}>
        <div className="campo">
          <Segmentado opciones={[['sube', 'Sube la deuda'], ['baja', 'Baja la deuda']]} valor={sentido} onCambiar={setSentido} />
        </div>
        <label className="campo">
          <span>Monto</span>
          <input className="input input--precio num" type="number" inputMode="decimal" min="0" step="any" value={monto} onChange={(e) => setMonto(e.target.value)} placeholder="$ 0" />
        </label>
        <div className="campo">
          <span>¿Por qué?</span>
          <div className="chips">
            {conceptos.map((t) => (
              <Chip key={t} activo={concepto === t} onClick={() => setConcepto(t)}>
                {t}
              </Chip>
            ))}
          </div>
          <input className="input" maxLength={160} value={concepto} onChange={(e) => setConcepto(e.target.value)} placeholder="O escribilo" />
        </div>
        <label className="campo">
          <span>Fecha</span>
          <input className="input" type="date" max={fechaISO()} value={dia} onChange={(e) => setDia(e.target.value)} />
        </label>
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--primario btn--ancho btn--grande" disabled={!(Number(monto) > 0) || !concepto.trim() || !dia || guardando}>
          {guardando ? 'Guardando…' : 'Guardar ajuste'}
        </button>
      </form>
    </Hoja>
  );
}

function HojaDatos({ titulo, inicial, onCerrar, onGuardar }) {
  const [d, setD] = useState({ nombre: inicial?.nombre || '', telefono: inicial?.telefono || '', dni: inicial?.dni || '', notas: inicial?.notas || '' });
  const { guardando, error, enviar } = useEnvio(onGuardar);
  const campo = (clave, etiqueta, props = {}) => (
    <label className="campo">
      <span>{etiqueta}</span>
      <input className="input" value={d[clave]} onChange={(e) => setD({ ...d, [clave]: e.target.value })} {...props} />
    </label>
  );
  return (
    <Hoja titulo={titulo} onCerrar={onCerrar} bloqueada={guardando}>
      <form onSubmit={(e) => enviar(e, d)}>
        {campo('nombre', 'Nombre y apellido', { maxLength: 100, required: true, autoFocus: !inicial })}
        {campo('telefono', 'Teléfono (opcional)', { maxLength: 40, inputMode: 'tel', placeholder: '11 5555-1234' })}
        {campo('dni', 'DNI (opcional)', { maxLength: 15, inputMode: 'numeric' })}
        {campo('notas', 'Notas (opcional)', { maxLength: 300, placeholder: 'Ej.: paga los viernes, vive cerca' })}
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--primario btn--ancho btn--grande" disabled={!d.nombre.trim() || guardando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </form>
    </Hoja>
  );
}
