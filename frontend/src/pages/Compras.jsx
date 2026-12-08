import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { fechaHora, plata } from '../lib/formato';
import { useCatalogo, useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, Hoja, useTostada } from '../components/Comunes';
import GrillaCarga, { grillaAPedido } from '../components/GrillaCarga';
import { IconoBasura, IconoBuscar, IconoCerrar, IconoMas } from '../components/Iconos';

/**
 * Compras a proveedores: lo que entra suma stock con su costo, y se anota
 * cuánto se pagó (puede quedar algo a pagar después).
 */
export default function Compras() {
  const { slug } = useParams();
  const [compras, setCompras] = useState(null);
  const [nueva, setNueva] = useState(false);
  const [ver, setVer] = useState(null);
  const [error, setError] = useState(null);
  const [tostada, avisar] = useTostada();
  const [vista, setVista] = useState('compras');
  const [saldos, setSaldos] = useState(null);
  const [aPagar, setAPagar] = useState(null);

  const cargar = () => {
    api('/compras').then(setCompras).catch((e) => setError(e.message));
    api('/proveedores/saldos').then(setSaldos).catch(() => {});
  };
  useEffect(() => {
    cargar();
  }, []);

  if (nueva) {
    return (
      <NuevaCompra
        onCancelar={() => setNueva(false)}
        onListo={(r) => {
          setNueva(false);
          cargar();
          avisar(`Compra registrada: ${r.unidades} prendas sumadas al stock`);
        }}
      />
    );
  }

  const deuda = (compras || []).reduce((s, c) => s + Math.max(0, c.total - c.pagado), 0);

  return (
    <>
      <Barra titulo="Compras" atras={`/panel`} />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <button type="button" className="btn btn--acento btn--ancho btn--grande" onClick={() => setNueva(true)}>
          <IconoMas /> Registrar una compra
        </button>
        <p className="muy-tenue">Lo que compres se suma al stock con su costo, así las estadísticas calculan la ganancia.</p>
        <Aviso>{error}</Aviso>
        <div className="segmentado" style={{ marginTop: 14 }} role="group" aria-label="Ver">
          <button type="button" aria-pressed={vista === 'compras'} onClick={() => setVista('compras')}>Compras</button>
          <button type="button" aria-pressed={vista === 'proveedores'} onClick={() => setVista('proveedores')}>
            Proveedores{deuda > 0 ? ` · debés ${plata(deuda)}` : ''}
          </button>
        </div>
        {vista === 'proveedores' && saldos && (
          <ul className="lista tarjeta lista--tarjeta seccion">
            {saldos.length === 0 && <li className="tenue">Todavía no hay proveedores.</li>}
            {saldos.map((s) => (
              <li key={s.id ?? 'sin'} className="fila-proveedor">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="una-linea"><strong>{s.nombre}</strong></div>
                  <div className="muy-tenue">Compraste {plata(s.comprado)} · pagaste {plata(s.pagado)}</div>
                </div>
                {s.debe > 0 ? (
                  <>
                    <span className="badge badge--alerta">Debés {plata(s.debe)}</span>
                    <button type="button" className="btn btn--primario btn--chico" onClick={() => setAPagar(s)}>Pagar</button>
                  </>
                ) : (
                  <span className="badge badge--ok">Al día</span>
                )}
              </li>
            ))}
          </ul>
        )}
        {vista === 'compras' && compras && compras.length > 0 && (
          <div className="cifras" style={{ marginTop: 14 }}>
            <div className="cifra">
              <div className="cifra__valor">{plata(compras.reduce((s, c) => s + c.total, 0))}</div>
              <div className="cifra__nombre">
                en {compras.length} {compras.length === 1 ? 'compra' : 'compras'} · {compras.reduce((s, c) => s + c.unidades, 0)} prendas
              </div>
            </div>
            <div className="cifra">
              <div className={`cifra__valor${deuda > 0 ? ' texto-alerta-fuerte' : ' texto-ok'}`}>{plata(deuda)}</div>
              <div className="cifra__nombre">{deuda > 0 ? 'falta pagar a proveedores' : 'todo pagado'}</div>
            </div>
          </div>
        )}
        {vista === 'compras' && compras && compras.length === 0 && <div className="vacio">Todavía no hay compras registradas.</div>}
        {vista === 'compras' && compras && compras.length > 0 && (
          <ul className="lista tarjeta lista--tarjeta seccion">
            {compras.map((c) => (
              <li key={c.id}>
                <button type="button" className="fila-boton" onClick={() => setVer(c.id)}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="una-linea">{c.proveedor || 'Sin proveedor'}</div>
                    <div className="muy-tenue">
                      {fechaHora(c.fecha)} · {c.unidades} prendas
                    </div>
                  </div>
                  {c.pagado < c.total && <span className="badge badge--alerta">Debe {plata(c.total - c.pagado)}</span>}
                  <strong className="num">{plata(c.total)}</strong>
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>
      {ver && (
        <DetalleCompra
          id={ver}
          slug={slug}
          onCerrar={() => setVer(null)}
          onPagado={() => {
            cargar();
            avisar('Pago anotado');
          }}
        />
      )}
      {aPagar && (
        <PagoProveedor
          proveedor={aPagar}
          onCerrar={() => setAPagar(null)}
          onListo={() => { setAPagar(null); cargar(); avisar('Pago anotado: sale de la caja'); }}
        />
      )}
      {tostada}
    </>
  );
}

/** Pago a un proveedor: se descuenta de las compras más viejas que se deben y sale de la caja. */
function PagoProveedor({ proveedor, onCerrar, onListo }) {
  const [medios, setMedios] = useState([]);
  const [medio, setMedio] = useState(null);
  const [monto, setMonto] = useState(proveedor.debe);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    api('/medios-pago').then((m) => {
      const ok = m.filter((x) => !x.esCuentaCorriente);
      setMedios(ok);
      setMedio((ok.find((x) => x.esEfectivo) || ok[0])?.id ?? null);
    });
  }, []);
  const queda = Math.max(0, proveedor.debe - (Number(monto) || 0));
  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      await api(`/proveedores/${proveedor.id ?? 0}/pagos`, { metodo: 'POST', datos: { monto: Number(monto), medioPagoId: medio } });
      onListo();
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };
  return (
    <Hoja titulo={`Pagar a ${proveedor.nombre}`} onCerrar={onCerrar}>
      <p className="muy-tenue" style={{ marginTop: 0 }}>Hoy le debés {plata(proveedor.debe)}. El pago se descuenta de las compras más viejas.</p>
      <label className="campo">
        <span>Cuánto le pagás</span>
        <input className="input input--precio num" type="number" inputMode="decimal" min="0" value={monto} onChange={(e) => setMonto(e.target.value)} />
      </label>
      <div className="chips" style={{ marginBottom: 6 }}>
        <Chip activo={Number(monto) === proveedor.debe} onClick={() => setMonto(proveedor.debe)}>Todo</Chip>
        <Chip activo={Number(monto) === Math.round(proveedor.debe / 2)} onClick={() => setMonto(Math.round(proveedor.debe / 2))}>La mitad</Chip>
      </div>
      <div className="campo">
        <span>Con qué</span>
        <div className="chips">
          {medios.map((m) => <Chip key={m.id} activo={medio === m.id} onClick={() => setMedio(m.id)}>{m.nombre}</Chip>)}
        </div>
      </div>
      <p className="muy-tenue">Después de este pago le seguís debiendo {plata(queda)}.</p>
      <Aviso>{error}</Aviso>
      <button type="button" className="btn btn--acento btn--ancho btn--grande" disabled={guardando || !medio || !(Number(monto) > 0) || Number(monto) > proveedor.debe} onClick={guardar}>
        {guardando ? 'Guardando…' : `Pagar ${plata(Number(monto) || 0)}`}
      </button>
    </Hoja>
  );
}

function NuevaCompra({ onCancelar, onListo }) {
  const { slug } = useParams();
  const { puede } = useSesion();
  const [proveedores, setProveedores] = useState([]);
  const [proveedorId, setProveedorId] = useState(null);
  const [nuevoProv, setNuevoProv] = useState(null);
  const [renglones, setRenglones] = useState([]); // { modeloId, nombre, codigoBase, valor1Id, valor2Id, detalle, cantidad, costoUnitario }
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState(null);
  const [cargarEn, setCargarEn] = useState(null); // ficha del modelo
  const [medios, setMedios] = useState([]);
  const [pagado, setPagado] = useState(null);
  const [medio, setMedio] = useState(null);
  const [actualizarCosto, setActualizarCosto] = useState(true);
  const [nota, setNota] = useState('');
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api('/proveedores').then((p) => setProveedores(p.filter((x) => x.activo)));
    api('/medios-pago').then((m) => {
      setMedios(m);
      setMedio((m.find((x) => x.esEfectivo) || m[0])?.id ?? null);
    });
  }, []);

  const total = renglones.reduce((s, r) => s + r.cantidad * r.costoUnitario, 0);
  const unidades = renglones.reduce((s, r) => s + r.cantidad, 0);
  const pagoAhora = pagado === null ? total : Number(pagado) || 0;

  const buscar = (e) => e.preventDefault();

  // Los resultados se van filtrando mientras se escribe.
  useEffect(() => {
    const q = texto.trim();
    if (!q) {
      setResultados(null);
      return undefined;
    }
    let vigente = true;
    const t = setTimeout(() => {
      api('/modelos', { query: { q, conStock: '0', limite: 15 } })
        .then((r) => vigente && setResultados(r.resultados))
        .catch((err) => vigente && setError(err.message));
    }, 250);
    return () => { vigente = false; clearTimeout(t); };
  }, [texto]);

  const crearProveedor = async () => {
    try {
      const p = await api('/proveedores', { metodo: 'POST', datos: nuevoProv });
      setProveedores((l) => [...l, p]);
      setProveedorId(p.id);
      setNuevoProv(null);
    } catch (e) {
      setError(e.message);
    }
  };

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const r = await api('/compras', {
        metodo: 'POST',
        datos: {
          proveedorId,
          nota: nota || undefined,
          actualizarCosto,
          items: renglones.map((r) => ({ modeloId: r.modeloId, valor1Id: r.valor1Id, valor2Id: r.valor2Id, cantidad: r.cantidad, costoUnitario: r.costoUnitario })),
          pago: pagoAhora > 0 ? { medioPagoId: medio, monto: pagoAhora } : undefined,
        },
      });
      onListo(r);
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };

  return (
    <>
      <Barra titulo="Nueva compra" acciones={<button type="button" className="btn btn--chico" onClick={onCancelar}>Cancelar</button>} />
      <main className="contenido" style={{ paddingTop: 14, paddingBottom: 30 }}>
        <section className="tarjeta">
          <h2>Proveedor</h2>
          <div className="chips" style={{ marginTop: 10 }}>
            <Chip activo={proveedorId === null} onClick={() => setProveedorId(null)}>
              Sin proveedor
            </Chip>
            {proveedores.map((p) => (
              <Chip key={p.id} activo={proveedorId === p.id} onClick={() => setProveedorId(p.id)}>
                {p.nombre}
              </Chip>
            ))}
            <Chip onClick={() => setNuevoProv({ nombre: '', telefono: '' })}>+ Nuevo</Chip>
          </div>
          {nuevoProv && (
            <div style={{ marginTop: 12 }}>
              <input className="input" placeholder="Nombre" value={nuevoProv.nombre} onChange={(e) => setNuevoProv({ ...nuevoProv, nombre: e.target.value })} style={{ marginBottom: 8 }} />
              <input className="input" placeholder="Teléfono (opcional)" inputMode="tel" value={nuevoProv.telefono} onChange={(e) => setNuevoProv({ ...nuevoProv, telefono: e.target.value })} style={{ marginBottom: 8 }} />
              <button type="button" className="btn btn--primario btn--ancho" disabled={!nuevoProv.nombre.trim()} onClick={crearProveedor}>
                Guardar proveedor
              </button>
            </div>
          )}
        </section>

        <section className="seccion">
          <h2>¿Qué entró?</h2>
          <form className="buscador" onSubmit={buscar} style={{ marginTop: 10 }}>
            <IconoBuscar />
            <input className="input" type="search" placeholder="Buscar producto (número o nombre)" value={texto} onChange={(e) => setTexto(e.target.value)} enterKeyHint="search" aria-label="Buscar producto" />
            {texto && (
              <button type="button" className="icono-btn" aria-label="Borrar búsqueda" onClick={() => setTexto('')}>
                <IconoCerrar />
              </button>
            )}
          </form>
          <p className="muy-tenue" style={{ margin: '6px 4px 0' }}>
            ¿Es un producto nuevo? Primero <Link to={`/panel/nuevo`}>cargalo</Link> con stock 0 y después volvé acá.
          </p>
          {resultados && (
            <ul className="lista tarjeta" style={{ marginTop: 10, padding: '0 14px' }}>
              {resultados.length === 0 && <li className="tenue">Sin resultados.</li>}
              {resultados.map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className="fila-boton"
                    onClick={async () => {
                      try {
                        setCargarEn(await api(`/modelos/${m.id}`));
                        setResultados(null);
                        setTexto('');
                      } catch (e) {
                        setError(e.message);
                      }
                    }}
                  >
                    {m.foto ? <img className="miniatura" src={m.foto} alt="" /> : <div className="miniatura" />}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div className="codigo muy-tenue">{m.codigoBase}</div>
                      <div>{m.nombre}</div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {renglones.length > 0 && (
            <ul className="lista" style={{ marginTop: 10 }}>
              {renglones.map((r, n) => (
                <li key={n}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div>
                      {r.cantidad}× <span className="codigo">{r.codigoBase}</span> {r.detalle}
                    </div>
                    <div className="muy-tenue">
                      {r.nombre} · {plata(r.costoUnitario)} c/u
                    </div>
                  </div>
                  <span className="num">{plata(r.cantidad * r.costoUnitario)}</span>
                  <button type="button" className="icono-btn" aria-label="Quitar" onClick={() => setRenglones((l) => l.filter((_, i) => i !== n))}>
                    <IconoBasura />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {renglones.length > 0 && (
          <section className="seccion tarjeta">
            <div className="total-grande" style={{ marginTop: 0 }}>
              <span>
                Total ({unidades} {unidades === 1 ? 'prenda' : 'prendas'})
              </span>
              <span className="num">{plata(total)}</span>
            </div>
            <label className="campo" style={{ marginTop: 12 }}>
              <span>¿Cuánto pagaste ahora?</span>
              <input className="input num" type="number" inputMode="decimal" min="0" value={pagado === null ? total : pagado} onChange={(e) => setPagado(e.target.value)} />
            </label>
            {pagoAhora < total && <p className="muy-tenue" style={{ marginTop: -6 }}>Quedan {plata(total - pagoAhora)} a pagar después (lo registrás desde la compra).</p>}
            {pagoAhora > 0 && (
              <div className="campo">
                <span>Con qué</span>
                <div className="chips">
                  {medios.map((m) => (
                    <Chip key={m.id} activo={medio === m.id} onClick={() => setMedio(m.id)}>
                      {m.nombre}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
            {puede('ver_costos') && (
              <label className="interruptor">
                <span>Actualizar el costo de los productos con este</span>
                <input type="checkbox" checked={actualizarCosto} onChange={(e) => setActualizarCosto(e.target.checked)} />
              </label>
            )}
            <label className="campo">
              <span>Nota (opcional)</span>
              <input className="input" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: factura 0001-0045" />
            </label>
            <Aviso>{error}</Aviso>
            <button type="button" className="btn btn--acento btn--ancho btn--grande" disabled={guardando || (pagoAhora > 0 && !medio)} onClick={guardar}>
              {guardando ? 'Guardando…' : `Registrar compra y sumar ${unidades} al stock`}
            </button>
          </section>
        )}
        {renglones.length === 0 && <Aviso>{error}</Aviso>}
      </main>
      {cargarEn && (
        <HojaRenglones
          ficha={cargarEn}
          onCerrar={() => setCargarEn(null)}
          onAgregar={(nuevos) => {
            setRenglones((l) => [...l, ...nuevos]);
            setCargarEn(null);
          }}
        />
      )}
    </>
  );
}

function HojaRenglones({ ficha, onCerrar, onAgregar }) {
  const cat = useCatalogo();
  const [valor, setValor] = useState(() => ({
    v1: [...new Set(ficha.variantes.map((v) => v.valor1?.id).filter(Boolean))],
    v2: [...new Set(ficha.variantes.map((v) => v.valor2?.id).filter(Boolean))],
    cantidades: {},
  }));
  const [costo, setCosto] = useState(ficha.costo ?? '');
  const pedido = grillaAPedido(valor, cat);
  const total = pedido.reduce((s, c) => s + c.cantidad, 0);
  const nombreValor = (n, id) => cat.atributo(n)?.valores.find((v) => v.id === id)?.nombre;

  return (
    <Hoja titulo={ficha.nombre} onCerrar={onCerrar}>
      <p className="muy-tenue" style={{ marginTop: 0 }}>
        <span className="codigo">{ficha.codigoBase}</span> · Escribí cuántas entraron de cada talle y color.
      </p>
      <GrillaCarga valor={valor} onCambiar={setValor} />
      <label className="campo" style={{ marginTop: 12 }}>
        <span>Costo por prenda</span>
        <input className="input input--precio num" type="number" inputMode="decimal" min="0" value={costo} onChange={(e) => setCosto(e.target.value)} placeholder="$ 0" />
      </label>
      <button
        type="button"
        className="btn btn--primario btn--ancho btn--grande"
        disabled={total === 0 || costo === ''}
        onClick={() =>
          onAgregar(
            pedido.map((c) => ({
              modeloId: ficha.id,
              nombre: ficha.nombre,
              codigoBase: ficha.codigoBase,
              valor1Id: c.valor1Id,
              valor2Id: c.valor2Id,
              detalle: [nombreValor(1, c.valor1Id), nombreValor(2, c.valor2Id)].filter(Boolean).join(' '),
              cantidad: c.cantidad,
              costoUnitario: Number(costo),
            }))
          )
        }
      >
        Agregar {total || ''} a la compra
      </button>
    </Hoja>
  );
}

function DetalleCompra({ id, slug, onCerrar, onPagado }) {
  const [compra, setCompra] = useState(null);
  const [medios, setMedios] = useState([]);
  const [pagar, setPagar] = useState(null);
  const [medio, setMedio] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api(`/compras/${id}`).then(setCompra).catch((e) => setError(e.message));
    api('/medios-pago').then((m) => {
      setMedios(m);
      setMedio(m[0]?.id ?? null);
    });
  }, [id]);
  const pagado = compra ? compra.pagos.reduce((s, p) => s + p.monto, 0) : 0;
  const debe = compra ? compra.total - pagado : 0;

  const registrar = async () => {
    try {
      setCompra(await api(`/compras/${id}/pagos`, { metodo: 'POST', datos: { monto: Number(pagar), medioPagoId: medio } }));
      setPagar(null);
      onPagado();
    } catch (e) {
      setError(e.message);
    }
  };

  return (
    <Hoja titulo={`Compra #${id}`} onCerrar={onCerrar}>
      <Aviso>{error}</Aviso>
      {!compra && !error && <div className="cargando">Cargando…</div>}
      {compra && (
        <>
          <div className="muy-tenue">
            {fechaHora(compra.fecha)} · {compra.proveedor?.nombre || 'Sin proveedor'}
            {compra.usuario && ` · ${compra.usuario}`}
            {compra.nota && ` · ${compra.nota}`}
          </div>
          <ul className="lista">
            {compra.items.map((i, n) => (
              <li key={n}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div>
                    {i.cantidad}× <Link to={`/panel/m/${i.modeloId}`} className="codigo">{i.codigo}</Link>
                  </div>
                  <div className="muy-tenue">
                    {i.nombre} · {plata(i.costoUnitario)} c/u
                  </div>
                </div>
                <span className="num">{plata(i.subtotal)}</span>
              </li>
            ))}
          </ul>
          <dl className="cuentas">
            <dt>
              <strong>Total</strong>
            </dt>
            <dd className="num">
              <strong>{plata(compra.total)}</strong>
            </dd>
            {compra.pagos.map((p, n) => (
              <span key={n} style={{ display: 'contents' }}>
                <dt className="muy-tenue">
                  Pagado {fechaHora(p.fecha)} · {p.medio}
                </dt>
                <dd className="num muy-tenue">{plata(p.monto)}</dd>
              </span>
            ))}
            {debe > 0 && (
              <>
                <dt className="texto-alerta">Falta pagar</dt>
                <dd className="num texto-alerta">{plata(debe)}</dd>
              </>
            )}
          </dl>
          {debe > 0 && pagar === null && (
            <button type="button" className="btn btn--ancho" style={{ marginTop: 14 }} onClick={() => setPagar(debe)}>
              Registrar un pago
            </button>
          )}
          {pagar !== null && (
            <div style={{ marginTop: 14 }}>
              <input className="input num" type="number" inputMode="decimal" value={pagar} onChange={(e) => setPagar(e.target.value)} aria-label="Monto del pago" />
              <div className="chips" style={{ margin: '10px 0' }}>
                {medios.map((m) => (
                  <Chip key={m.id} activo={medio === m.id} onClick={() => setMedio(m.id)}>
                    {m.nombre}
                  </Chip>
                ))}
              </div>
              <button type="button" className="btn btn--acento btn--ancho" disabled={!(Number(pagar) > 0)} onClick={registrar}>
                Guardar pago
              </button>
            </div>
          )}
        </>
      )}
    </Hoja>
  );
}
