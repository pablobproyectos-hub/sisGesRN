import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api';
import { fechaHora, plata } from '../lib/formato';
import { useCarrito } from '../lib/carrito';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, Hoja, Paso, useTostada } from '../components/Comunes';
import GrillaStock from '../components/GrillaStock';
import PlanTarjeta, { pidePlan, planElegido, recargoDePlan, textoPlan } from '../components/PlanTarjeta';
import CuentaDelCliente from '../components/CuentaDelCliente';
import Escaner, { codigoDesdeQr } from '../components/Escaner';
import { IconoBasura, IconoBuscar, IconoCerrar, IconoCheck, IconoPercha, IconoQr } from '../components/Iconos';

/**
 * Vender en el local.
 *  - Se busca por código completo (147MN), por número de modelo (147) o por
 *    nombre ("remera negra"): si no es un código exacto, se elige el talle y
 *    color tocando la grilla.
 *  - Cobro con descuento, una o varias formas de pago y vuelto.
 *  - Cambios y devoluciones: desde una venta anterior se marcan las prendas
 *    que vuelven; restan del total.
 */
/** Agrupa las ventas por día (Hoy, Ayer, fecha), con cantidad y total sin las anuladas. */
function porDia(ventas) {
  const clave = (d) => d.toLocaleDateString('en-CA');
  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  const grupos = new Map();
  for (const v of ventas) {
    const d = new Date(v.fecha);
    const k = clave(d);
    if (!grupos.has(k)) {
      const nombre = k === clave(hoy) ? 'Hoy' : k === clave(ayer) ? 'Ayer' : d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' });
      grupos.set(k, { dia: k, nombre: nombre.charAt(0).toUpperCase() + nombre.slice(1), ventas: [], cantidad: 0, total: 0 });
    }
    const g = grupos.get(k);
    g.ventas.push(v);
    if (!v.anulada) {
      g.total += v.total;
      if (v.total > 0) g.cantidad += 1;
    }
  }
  return [...grupos.values()];
}

const RANGOS = [
  ['hoy', 'Hoy'],
  ['ayer', 'Ayer'],
  ['hace2', 'Hace 2 días'],
  ['semana', 'Esta semana'],
  ['pasada', 'Semana pasada'],
  ['antes', 'Más antiguas'],
];
/** En qué período cae una venta, según cuántos días pasaron. */
function rangoDe(fecha) {
  const hoy = new Date();
  const dias = Math.round((new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()) - new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate())) / 86400000);
  if (dias <= 0) return 'hoy';
  if (dias === 1) return 'ayer';
  if (dias === 2) return 'hace2';
  if (dias <= 6) return 'semana';
  if (dias <= 13) return 'pasada';
  return 'antes';
}

export default function Vender() {
  const { sesion, puede } = useSesion();
  const carrito = useCarrito();
  const [texto, setTexto] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [opciones, setOpciones] = useState(null); // códigos ambiguos
  const [modelos, setModelos] = useState(null); // varios modelos encontrados
  const [elegirEn, setElegirEn] = useState(null); // modeloId para elegir talle/color
  const [escanear, setEscanear] = useState(false);
  const [cobrar, setCobrar] = useState(false);
  const [hecha, setHecha] = useState(null);
  const [error, setError] = useState(null);
  const [ultimas, setUltimas] = useState([]);
  const [verVenta, setVerVenta] = useState(null);
  const [rango, setRango] = useState(null); // null = plegado
  const [tostada, avisar] = useTostada();

  const cargarUltimas = () => api('/ventas', { query: { limite: 100 } }).then(setUltimas).catch(() => {});
  useEffect(() => {
    cargarUltimas();
  }, []);

  const agregar = (r) => {
    const enCarrito = carrito.llevar.find((i) => i.varianteId === r.varianteId)?.cantidad || 0;
    const vuelve = carrito.devolver.filter((i) => i.varianteId === r.varianteId).reduce((s, i) => s + i.cantidad, 0);
    if (r.stock + vuelve - enCarrito <= 0) {
      setError(`No queda stock de ${r.codigo}.`);
      return;
    }
    carrito.agregar({ varianteId: r.varianteId, codigo: r.codigo, nombre: r.nombre, detalle: r.detalle, precio: r.precio, stock: r.stock, foto: r.foto });
    avisar(`${r.codigo} agregado`);
    setTexto('');
    setOpciones(null);
    setModelos(null);
    setElegirEn(null);
  };

  const buscar = async (entrada) => {
    setError(null);
    setHecha(null);
    const limpio = entrada.trim();
    if (!limpio) return;
    setBuscando(true);
    try {
      // 1) ¿Es un código completo (modelo + talle + color)?
      const exactos = await api(`/variantes/codigo/${encodeURIComponent(limpio)}`);
      if (exactos.length === 1) return agregar(exactos[0]);
      if (exactos.length > 1) return setOpciones(exactos);
      // 2) Número de modelo o nombre: se elige talle y color.
      const res = await api('/modelos', { query: { q: limpio, limite: 20 } });
      if (res.resultados.length === 1) setElegirEn(res.resultados[0].id);
      else if (res.resultados.length > 1) setModelos(res.resultados);
      else setError(`No encontramos "${limpio}" con stock. Probá con el número de modelo (ej. 147) o una palabra del nombre.`);
    } catch (e) {
      setError(e.message);
    } finally {
      setBuscando(false);
    }
  };

  // Al escribir un nombre, van apareciendo los productos debajo (sin abrir ventanas).
  // Si empieza con número es un código o un modelo: eso se resuelve con Enter.
  const [sugeridos, setSugeridos] = useState(null);
  useEffect(() => {
    const q = texto.trim();
    if (q.length < 2 || /^\d/.test(q)) {
      setSugeridos(null);
      return undefined;
    }
    let vigente = true;
    const t = setTimeout(() => {
      api('/modelos', { query: { q, limite: 12 } })
        .then((r) => vigente && setSugeridos(r.resultados))
        .catch(() => {});
    }, 250);
    return () => { vigente = false; clearTimeout(t); };
  }, [texto]);

  const vacio = carrito.items.length === 0;

  return (
    <>
      <Barra titulo="Vender" />
      <main className="contenido" style={{ paddingTop: 16 }}>
        <form
          className="buscador"
          onSubmit={(e) => {
            e.preventDefault();
            buscar(texto);
          }}
        >
          <IconoBuscar />
          <input
            className="input"
            placeholder="Código o nombre"
            aria-label="Buscar producto para vender"
            autoComplete="off"
            enterKeyHint="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          {texto ? (
            <button key="borrar" type="button" className="icono-btn" aria-label="Borrar búsqueda" onClick={() => setTexto('')}>
              <IconoCerrar />
            </button>
          ) : (
            <button key="qr" type="button" className="icono-btn icono-btn--qr" aria-label="Escanear QR" onClick={() => setEscanear(true)}>
              <IconoQr />
            </button>
          )}
        </form>
        <p className="muy-tenue ayuda-busqueda">
          Ej.: <span className="codigo">147MN</span> lo agrega directo · <span className="codigo">147</span> o “remera” te deja elegir talle y color.
          {buscando && ' Buscando…'}
        </p>

        {sugeridos && (
          <ul className="lista tarjeta" style={{ marginTop: 10, padding: '0 14px' }}>
            {sugeridos.length === 0 && <li className="tenue">No hay productos con stock así.</li>}
            {sugeridos.map((m) => (
              <li key={m.id}>
                <button type="button" className="fila-boton" onClick={() => setElegirEn(m.id)}>
                  {m.foto ? <img className="miniatura" src={m.foto} alt="" /> : <div className="miniatura" />}
                  <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                    <div style={{ fontWeight: 600 }}>{m.nombre}</div>
                    <div className="muy-tenue">
                      <span className="codigo">{m.codigoBase}</span> · {m.stockTotal} en stock
                    </div>
                  </div>
                  <span className="num">{plata(m.precioVenta)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {hecha && (
          <div className="exito" role="status">
            <span className="exito__icono">
              <IconoCheck />
            </span>
            <div className="exito__texto">
              <strong>
                {hecha.total < 0 ? 'Devolución registrada' : hecha.devuelto < 0 ? 'Cambio registrado' : 'Venta registrada'}
                {hecha.total !== 0 && ` · ${plata(Math.abs(hecha.total))}`}
              </strong>
              <span>
                {[
                  hecha.cliente && `Cliente: ${hecha.cliente.nombre}`,
                  ...hecha.pagos.map((p) => `${p.medio}${textoPlan(p)}${p.cuenta ? ` (${p.cuenta})` : ''} ${plata(Math.abs(p.monto))}`),
                  hecha.vuelto > 0 && `Vuelto ${plata(hecha.vuelto)}`,
                  'El stock ya se actualizó.',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </div>
          </div>
        )}
        <Aviso>{error}</Aviso>

        {vacio && !hecha && (
          <button type="button" className="vender-vacio" onClick={() => setEscanear(true)}>
            <span className="vender-vacio__icono">
              <IconoQr />
            </span>
            <strong>Escaneá la etiqueta</strong>
            <span className="muy-tenue">o escribí el código arriba para empezar la venta</span>
          </button>
        )}

        {carrito.devolver.length > 0 && (
          <section className="seccion">
            <h2 className="rotulo-seccion">Vuelve al local</h2>
            <Renglones items={carrito.devolver} carrito={carrito} />
          </section>
        )}
        {carrito.llevar.length > 0 && (
          <section className="seccion">
            {carrito.devolver.length > 0 && <h2 className="rotulo-seccion">Se lleva</h2>}
            <Renglones items={carrito.llevar} carrito={carrito} />
          </section>
        )}

        {!vacio && (
          <div className="barra-total">
            <div className="barra-total__fila">
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="barra-total__cuenta">
                  {carrito.unidadesLlevar > 0 && `${carrito.unidadesLlevar} ${carrito.unidadesLlevar === 1 ? 'prenda' : 'prendas'}`}
                  {carrito.devolver.length > 0 && `${carrito.unidadesLlevar > 0 ? ' · ' : ''}con devolución`}
                </div>
                <div className="barra-total__monto num">
                  {carrito.total < 0 ? `Devolver ${plata(-carrito.total)}` : plata(carrito.total)}
                </div>
              </div>
              <button type="button" className="btn btn--acento btn--grande" onClick={() => setCobrar(true)}>
                {carrito.total < 0 ? 'Devolver' : 'Cobrar'}
              </button>
            </div>
          </div>
        )}

        {ultimas.length > 0 && (
          <section className="seccion">
            <h2 className="rotulo-seccion">Ventas anteriores</h2>
            <div className="chips chips--fila" role="group" aria-label="Período">
              {RANGOS.map(([k, nombre]) => {
                const n = ultimas.filter((v) => rangoDe(new Date(v.fecha)) === k).length;
                if (!n) return null;
                return (
                  <Chip key={k} activo={rango === k} onClick={() => setRango(rango === k ? null : k)}>
                    {nombre} · {n}
                  </Chip>
                );
              })}
            </div>
            {!rango && <p className="muy-tenue" style={{ margin: '8px 4px 0' }}>Elegí un período para ver sus ventas, hacer un cambio o devolución, o anularlas.</p>}
            {rango && porDia(ultimas.filter((v) => rangoDe(new Date(v.fecha)) === rango)).map((g) => (
              <div key={g.dia} className="grupo-dia">
                <div className="grupo-dia__cabeza">
                  <strong>{g.nombre}</strong>
                  <span className="muy-tenue num">
                    {g.cantidad} {g.cantidad === 1 ? 'venta' : 'ventas'} · {plata(g.total)}
                  </span>
                </div>
                <ul className="lista tarjeta lista--tarjeta">
                  {g.ventas.map((v) => (
                    <li key={v.id}>
                      <button type="button" className="fila-boton" onClick={() => setVerVenta(v.id)}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div className="una-linea" style={{ textDecoration: v.anulada ? 'line-through' : 'none' }}>
                            {v.items.map((i) => `${Math.abs(i.cantidad) > 1 ? `${Math.abs(i.cantidad)}× ` : ''}${i.cantidad < 0 ? '↩ ' : ''}${i.descripcion || i.codigo}`).join(', ')}
                          </div>
                          <div className="muy-tenue una-linea">
                            {new Date(v.fecha).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })}
                            {v.pagos.length > 0 && ` · ${v.pagos.map((p) => p.medio).join(' + ')}`}
                            {v.cliente && ` · ${v.cliente.nombre}`}
                            {v.usuario && sesion.usuario.nombre !== v.usuario ? ` · ${v.usuario}` : ''}
                          </div>
                        </div>
                        {v.anulada ? <span className="badge badge--error">Anulada</span> : v.esCambio ? <span className="badge badge--alerta">Cambio</span> : null}
                        <strong className="num">{plata(v.total)}</strong>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        )}
      </main>

      {cobrar && (
        <Cobrar
          carrito={carrito}
          sesion={sesion}
          onCerrar={() => setCobrar(false)}
          onListo={(venta) => {
            carrito.vaciar();
            setCobrar(false);
            setHecha(venta);
            setError(null);
            cargarUltimas();
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
        />
      )}

      {opciones && (
        <Hoja titulo="¿Cuál de estos?" onCerrar={() => setOpciones(null)}>
          <ul className="lista">
            {opciones.map((r) => (
              <li key={r.varianteId}>
                <button type="button" className="btn btn--ancho" style={{ justifyContent: 'space-between' }} onClick={() => agregar(r)}>
                  <span className="codigo">{r.codigo}</span>
                  <span className="tenue">
                    {r.detalle} · {r.stock} en stock
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </Hoja>
      )}

      {modelos && (
        <Hoja titulo={`Encontramos ${modelos.length}`} onCerrar={() => setModelos(null)}>
          <ul className="lista">
            {modelos.map((m) => (
              <li key={m.id}>
                <button
                  type="button"
                  className="fila-boton"
                  onClick={() => {
                    setModelos(null);
                    setElegirEn(m.id);
                  }}
                >
                  {m.foto ? <img className="miniatura" src={m.foto} alt="" /> : <div className="miniatura" />}
                  <div style={{ flex: 1, minWidth: 0, textAlign: 'left' }}>
                    <div style={{ fontWeight: 600 }}>{m.nombre}</div>
                    <div className="muy-tenue">
                      <span className="codigo">{m.codigoBase}</span> · {m.stockTotal} en stock
                    </div>
                  </div>
                  <span className="num">{plata(m.precioVenta)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Hoja>
      )}

      {elegirEn && <ElegirVariante modeloId={elegirEn} onCerrar={() => setElegirEn(null)} onElegir={agregar} />}

      {verVenta && (
        <DetalleVenta
          id={verVenta}
          puede={puede}
          onCerrar={() => setVerVenta(null)}
          onCambio={(n) => {
            setVerVenta(null);
            avisar(`${n} ${n === 1 ? 'prenda vuelve' : 'prendas vuelven'}: ahora agregá lo que se lleva`);
          }}
          onAnulada={() => {
            setVerVenta(null);
            cargarUltimas();
            avisar('Venta anulada: el stock volvió');
          }}
        />
      )}

      {escanear && (
        <Escaner
          onLeer={(t) => {
            setEscanear(false);
            buscar(codigoDesdeQr(t));
          }}
          onCerrar={() => setEscanear(false)}
        />
      )}
      {tostada}
    </>
  );
}

function Renglones({ items, carrito }) {
  return (
    <ul className="renglones">
      {items.map((i) => (
        <li key={i.clave} className={`renglon${i.devolucion ? ' renglon--devuelve' : ''}`}>
          <div className="renglon__foto">{i.foto ? <img src={i.foto} alt="" /> : <IconoPercha />}</div>
          <div className="renglon__info">
            <span className="renglon__nombre">{i.nombre}</span>
            <span className="renglon__meta">
              <span className="pildora codigo">{i.codigo}</span>
              {i.detalle}
              {i.ventaId && ` · de la venta #${i.ventaId}`}
            </span>
            <span className="renglon__precio num">
              {i.devolucion && '− '}
              {plata(i.precio)}
              {i.cantidad > 1 && <span className="tenue"> · {plata(i.precio * i.cantidad)}</span>}
            </span>
          </div>
          <button type="button" className="icono-btn renglon__quitar" aria-label={`Quitar ${i.codigo}`} onClick={() => carrito.cambiar(i.clave, 0)}>
            <IconoBasura />
          </button>
          <div className="renglon__paso">
            <Paso valor={i.cantidad} min={1} max={i.devolucion ? i.max ?? 999 : i.stock} onCambiar={(n) => carrito.cambiar(i.clave, n)} etiqueta={`Cantidad de ${i.codigo}`} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Grilla de talles y colores de un modelo para elegir qué se vende. */
function ElegirVariante({ modeloId, onCerrar, onElegir }) {
  const [ficha, setFicha] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api(`/modelos/${modeloId}`).then(setFicha).catch((e) => setError(e.message));
  }, [modeloId]);
  const detalle = (v) => [v.valor1?.nombre, v.valor2?.nombre].filter(Boolean).join(' · ');
  return (
    <Hoja titulo={ficha ? ficha.nombre : 'Elegí talle y color'} onCerrar={onCerrar}>
      <Aviso>{error}</Aviso>
      {!ficha && !error && <div className="cargando">Cargando…</div>}
      {ficha && (
        <>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 12 }}>
            {ficha.fotos[0] ? <img className="miniatura" src={ficha.fotos[0].url} alt="" style={{ width: 64, height: 64 }} /> : null}
            <div>
              <div className="codigo tenue">{ficha.codigoBase}</div>
              <div className="num" style={{ fontSize: '1.3rem', fontWeight: 700 }}>
                {plata(ficha.precioVenta)}
              </div>
            </div>
          </div>
          <p className="muy-tenue" style={{ marginTop: 0 }}>
            Tocá la casilla del talle y color. El número es lo que queda en stock.
          </p>
          <GrillaStock
            variantes={ficha.variantes}
            onTocar={(v) =>
              v.stock > 0 &&
              onElegir({ varianteId: v.id, codigo: v.codigo, nombre: ficha.nombre, detalle: detalle(v), precio: ficha.precioVenta, stock: v.stock, foto: ficha.fotos[0]?.url || null })
            }
          />
        </>
      )}
    </Hoja>
  );
}

const DESCUENTOS = [5, 10, 15, 20];
const RECARGOS = [5, 10, 15, 20];

/** Cobro: descuento, formas de pago (una o varias) y vuelto. */
function Cobrar({ carrito, sesion, onCerrar, onListo }) {
  const [medios, setMedios] = useState(null);
  const [descTipo, setDescTipo] = useState('porcentaje');
  const [descValor, setDescValor] = useState(0);
  const [otroDesc, setOtroDesc] = useState(false);
  const [recTipo, setRecTipo] = useState('porcentaje');
  const [recValor, setRecValor] = useState(0);
  const [otroRec, setOtroRec] = useState(false);
  const [parcial, setParcial] = useState(false); // entrega solo una parte, el resto queda en cuenta corriente
  const [entrega, setEntrega] = useState('');
  const [dividir, setDividir] = useState(false);
  const [medioUnico, setMedioUnico] = useState(null);
  const [montos, setMontos] = useState({}); // medioId -> monto (al dividir)
  const [pagaCon, setPagaCon] = useState('');
  const [cuentas, setCuentas] = useState([]);
  const [cuentaPorMedio, setCuentaPorMedio] = useState({}); // medioId -> cuentaId
  const [planPorMedio, setPlanPorMedio] = useState({}); // medioId -> { tarjeta, cuotas }
  const [cliente, setCliente] = useState(null);
  const [nota, setNota] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api('/medios-pago')
      .then((m) => {
        setMedios(m);
        setMedioUnico((m.find((x) => x.esEfectivo) || m[0])?.id ?? null);
      })
      .catch((e) => setError(e.message));
    api('/cuentas-destino')
      .then(setCuentas)
      .catch(() => {});
  }, []);

  const tope = sesion.usuario.esAdmin ? null : sesion.usuario.topeDescuento;
  const descuento = useMemo(() => {
    const v = Number(descValor) || 0;
    if (descTipo === 'porcentaje') return Math.round((carrito.subtotal * v) / 100);
    return Math.min(v, carrito.subtotal);
  }, [descTipo, descValor, carrito.subtotal]);
  const recargo = useMemo(() => {
    const v = Number(recValor) || 0;
    if (carrito.subtotal <= 0) return 0;
    return recTipo === 'porcentaje' ? Math.round((carrito.subtotal * Math.min(v, 100)) / 100) : v;
  }, [recTipo, recValor, carrito.subtotal]);
  const total = carrito.subtotal - descuento + recargo - carrito.devuelto;
  const devolver = total < 0;
  const pctDescuento = carrito.subtotal > 0 ? (descuento / carrito.subtotal) * 100 : 0;
  const pasaTope = tope !== null && pctDescuento > tope + 0.001;

  const efectivoId = medios?.find((m) => m.esEfectivo)?.id;
  const ccId = medios?.find((m) => m.esCuentaCorriente)?.id;
  const entregaN = parcial ? Math.min(Math.max(Number(entrega) || 0, 0), total) : 0;
  const resto = parcial ? Math.round((total - entregaN) * 100) / 100 : 0;
  const pagos = parcial
    ? [entregaN > 0 && { medioPagoId: medioUnico, monto: entregaN }, resto > 0 && { medioPagoId: ccId, monto: resto }].filter(Boolean)
    : dividir
    ? Object.entries(montos)
        .map(([id, monto]) => ({ medioPagoId: Number(id), monto: (devolver ? -1 : 1) * (Number(monto) || 0) }))
        .filter((p) => p.monto !== 0)
    : total === 0
      ? []
      : [{ medioPagoId: medioUnico, monto: total }];
  const medioPorId = new Map((medios || []).map((m) => [m.id, m]));
  // A qué cuenta llegó cada transferencia (solo al cobrar y si hay cuentas cargadas).
  const piden = pagos.filter((p) => p.monto > 0 && medioPorId.get(p.medioPagoId)?.pideCuenta && cuentas.length > 0);
  const faltaCuenta = piden.some((p) => !cuentaPorMedio[p.medioPagoId]);
  const aCuentaCorriente = pagos.some((p) => medioPorId.get(p.medioPagoId)?.esCuentaCorriente);
  const faltaCliente = aCuentaCorriente && !cliente;
  for (const p of pagos) if (cuentaPorMedio[p.medioPagoId] && medioPorId.get(p.medioPagoId)?.pideCuenta) p.cuentaDestinoId = cuentaPorMedio[p.medioPagoId];
  // Tarjetas: cada pago va sin recargo; las cuotas lo suman aparte (el servidor lo vuelve a calcular).
  const conTarjeta = pagos.filter((p) => p.monto > 0 && pidePlan(medioPorId.get(p.medioPagoId)));
  const faltaPlan = conTarjeta.some((p) => !planElegido(medioPorId.get(p.medioPagoId), planPorMedio[p.medioPagoId]));
  const recargoTarjeta = conTarjeta.reduce((s, p) => s + recargoDePlan(medioPorId.get(p.medioPagoId), p.monto, planPorMedio[p.medioPagoId]), 0);
  const sumaPagos = pagos.reduce((s, p) => s + p.monto, 0);
  const falta = Math.round((total - sumaPagos) * 100) / 100;
  const efectivoACobrar = pagos.filter((p) => p.medioPagoId === efectivoId).reduce((s, p) => s + p.monto, 0);
  const vuelto = !devolver && efectivoACobrar > 0 && Number(pagaCon) > efectivoACobrar ? Number(pagaCon) - efectivoACobrar : 0;

  const confirmar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const venta = await api('/ventas', {
        metodo: 'POST',
        datos: {
          items: carrito.items.map((i) => ({ varianteId: i.varianteId, cantidad: i.devolucion ? -i.cantidad : i.cantidad, ventaItemId: i.ventaItemId || undefined })),
          descuento: descuento > 0 ? { tipo: descTipo, valor: Number(descValor) } : undefined,
          recargo: recargo > 0 ? { tipo: recTipo, valor: Number(recValor) } : undefined,
          pagos: pagos.map((p) => (conTarjeta.includes(p) ? { ...p, ...planPorMedio[p.medioPagoId] } : p)),
          clienteId: cliente ? cliente.id : undefined,
          nota: nota || undefined,
        },
      });
      onListo({
        ...venta,
        vuelto,
        pagos: venta.pagos.map((p) => ({ ...p, cuenta: cuentas.find((c) => c.id === p.cuentaDestinoId)?.nombre })),
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <Hoja titulo={devolver ? 'Devolver plata' : 'Cobrar'} onCerrar={onCerrar} bloqueada={guardando}>
      <div className="resumen-cobro">
      <dl className="cuentas">
        {carrito.subtotal > 0 && (
          <>
            <dt>Se lleva</dt>
            <dd className="num">{plata(carrito.subtotal)}</dd>
          </>
        )}
        {carrito.devuelto > 0 && (
          <>
            <dt>Devuelve</dt>
            <dd className="num">− {plata(carrito.devuelto)}</dd>
          </>
        )}
        {descuento > 0 && (
          <>
            <dt>Descuento {descTipo === 'porcentaje' ? `${descValor}%` : ''}</dt>
            <dd className="num">− {plata(descuento)}</dd>
          </>
        )}
        {recargo > 0 && (
          <>
            <dt>Recargo {recTipo === 'porcentaje' ? `${recValor}%` : ''}</dt>
            <dd className="num">+ {plata(recargo)}</dd>
          </>
        )}
        {recargoTarjeta > 0 && (
          <>
            <dt>Recargo tarjeta</dt>
            <dd className="num">+ {plata(recargoTarjeta)}</dd>
          </>
        )}
      </dl>
      <div className="total-grande">
        <span>{devolver ? 'Se le devuelve' : 'Total'}</span>
        <span className="num">{plata(Math.abs(total + recargoTarjeta))}</span>
      </div>
      </div>

      {carrito.subtotal > 0 && (
        <section style={{ marginTop: 18 }}>
          <div className="etiqueta-campo">Descuento{tope !== null ? ` (hasta ${tope}%)` : ''}</div>
          <div className="chips">
            <Chip
              activo={!descValor}
              onClick={() => {
                setDescValor(0);
                setOtroDesc(false);
              }}
            >
              Sin descuento
            </Chip>
            {DESCUENTOS.filter((d) => tope === null || d <= tope).map((d) => (
              <Chip
                key={d}
                activo={descTipo === 'porcentaje' && Number(descValor) === d && !otroDesc}
                onClick={() => {
                  setDescTipo('porcentaje');
                  setDescValor(d);
                  setOtroDesc(false);
                }}
              >
                {d}%
              </Chip>
            ))}
            <Chip activo={otroDesc} onClick={() => setOtroDesc(true)}>
              Otro
            </Chip>
          </div>
          {otroDesc && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <select className="input" style={{ width: 120 }} value={descTipo} onChange={(e) => setDescTipo(e.target.value)} aria-label="Tipo de descuento">
                <option value="porcentaje">%</option>
                <option value="monto">$</option>
              </select>
              <input className="input num" type="number" inputMode="decimal" min="0" value={descValor || ''} placeholder="0" onChange={(e) => setDescValor(e.target.value)} aria-label="Valor del descuento" />
            </div>
          )}
          {pasaTope && <Aviso>Tu descuento máximo es {tope}%.</Aviso>}
        </section>
      )}

      {carrito.subtotal > 0 && (
        <section style={{ marginTop: 14 }}>
          <div className="etiqueta-campo">Recargo</div>
          <div className="chips">
            <Chip
              activo={!recValor}
              onClick={() => {
                setRecValor(0);
                setOtroRec(false);
              }}
            >
              Sin recargo
            </Chip>
            {RECARGOS.map((d) => (
              <Chip
                key={d}
                activo={recTipo === 'porcentaje' && Number(recValor) === d && !otroRec}
                onClick={() => {
                  setRecTipo('porcentaje');
                  setRecValor(d);
                  setOtroRec(false);
                }}
              >
                {d}%
              </Chip>
            ))}
            <Chip activo={otroRec} onClick={() => setOtroRec(true)}>
              Otro
            </Chip>
          </div>
          {otroRec && (
            <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
              <select className="input" style={{ width: 120 }} value={recTipo} onChange={(e) => setRecTipo(e.target.value)} aria-label="Tipo de recargo">
                <option value="porcentaje">%</option>
                <option value="monto">$</option>
              </select>
              <input className="input num" type="number" inputMode="decimal" min="0" value={recValor || ''} placeholder="0" onChange={(e) => setRecValor(e.target.value)} aria-label="Valor del recargo" />
            </div>
          )}
        </section>
      )}

      {total !== 0 && medios && (
        <section style={{ marginTop: 14 }}>
          <div className="etiqueta-campo" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span>{devolver ? '¿Cómo se le devuelve?' : '¿Cómo paga?'}</span>
            <span style={{ display: 'flex', gap: 14 }}>
              {!devolver && ccId && (
                <button
                  type="button"
                  className="btn-texto"
                  onClick={() => {
                    const nuevo = !parcial;
                    setParcial(nuevo);
                    setDividir(false);
                    setMontos({});
                    if (nuevo && medioPorId.get(medioUnico)?.esCuentaCorriente) setMedioUnico(efectivoId ?? medios.find((m) => !m.esCuentaCorriente)?.id ?? null);
                  }}
                >
                  {parcial ? 'Paga todo' : 'Paga una parte'}
                </button>
              )}
              {!parcial && (
                <button
                  type="button"
                  className="btn-texto"
                  onClick={() => {
                    setDividir(!dividir);
                    setMontos(dividir ? {} : { [medioUnico]: Math.abs(total) });
                  }}
                >
                  {dividir ? 'Un solo pago' : 'Dividir pago'}
                </button>
              )}
            </span>
          </div>
          {parcial && (
            <>
              <label className="campo" style={{ marginBottom: 8 }}>
                <span>¿Cuánto entrega ahora?</span>
                <input className="input input--precio num" type="number" inputMode="decimal" min="0" max={total} step="any" autoFocus value={entrega} onChange={(e) => setEntrega(e.target.value)} placeholder="$ 0" />
              </label>
              {entregaN > 0 && (
                <div className="chips" style={{ marginBottom: 8 }}>
                  {medios
                    .filter((m) => !m.esCuentaCorriente)
                    .map((m) => (
                      <Chip key={m.id} activo={medioUnico === m.id} onClick={() => setMedioUnico(m.id)}>
                        {m.nombre}
                      </Chip>
                    ))}
                </div>
              )}
              <div className={resto > 0 ? 'texto-alerta' : 'muy-tenue'}>{resto > 0 ? `Queda debiendo ${plata(resto)}.` : 'Con eso paga todo: no queda deuda.'}</div>
            </>
          )}
          {!parcial && !dividir && (
            <div className="chips">
              {medios.map((m) => (
                <Chip key={m.id} activo={medioUnico === m.id} onClick={() => setMedioUnico(m.id)}>
                  {m.nombre}
                </Chip>
              ))}
            </div>
          )}
          {dividir && (
            <div className="pagos-divididos">
              {medios.map((m) => (
                <label key={m.id} className="pago-fila">
                  <span>{m.nombre}</span>
                  <input
                    className="input num"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    placeholder="0"
                    value={montos[m.id] ?? ''}
                    onChange={(e) => setMontos({ ...montos, [m.id]: e.target.value })}
                    onFocus={(e) => {
                      if (!montos[m.id] && falta !== 0) setMontos({ ...montos, [m.id]: Math.abs(falta) });
                      else e.target.select();
                    }}
                  />
                </label>
              ))}
              <div className={falta === 0 ? 'muy-tenue' : 'texto-alerta'}>
                {falta === 0 ? 'Los pagos cubren el total.' : falta * (devolver ? -1 : 1) > 0 ? `Falta ${plata(Math.abs(falta))}` : `Sobran ${plata(Math.abs(falta))}`}
              </div>
              {!devolver && falta > 0 && ccId && (
                <button type="button" className="btn btn--ancho" style={{ marginTop: 6 }} onClick={() => setMontos({ ...montos, [ccId]: Math.round(((Number(montos[ccId]) || 0) + falta) * 100) / 100 })}>
                  Dejar {plata(falta)} en cuenta corriente
                </button>
              )}
            </div>
          )}
          {conTarjeta.map((p) => (
            <PlanTarjeta
              key={p.medioPagoId}
              medio={medioPorId.get(p.medioPagoId)}
              base={p.monto}
              valor={planPorMedio[p.medioPagoId]}
              onElegir={(sel) => setPlanPorMedio({ ...planPorMedio, [p.medioPagoId]: sel })}
            />
          ))}
          {piden.map((p) => (
            <div key={p.medioPagoId} style={{ marginTop: 12 }}>
              <div className="etiqueta-campo">
                ¿A qué cuenta llegó {piden.length > 1 || dividir ? `lo de ${medioPorId.get(p.medioPagoId).nombre}` : 'la plata'}?
              </div>
              <div className="chips">
                {cuentas.map((c) => (
                  <Chip key={c.id} activo={cuentaPorMedio[p.medioPagoId] === c.id} onClick={() => setCuentaPorMedio({ ...cuentaPorMedio, [p.medioPagoId]: c.id })}>
                    {c.nombre}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
          {aCuentaCorriente && (
            <div style={{ marginTop: 12 }}>
              <div className="etiqueta-campo">{devolver ? '¿A qué cliente se le descuenta de la cuenta?' : '¿A qué cliente se le anota?'}</div>
              <CuentaDelCliente
                cliente={cliente}
                onElegir={setCliente}
                devolver={devolver}
                resto={pagos.filter((p) => medioPorId.get(p.medioPagoId)?.esCuentaCorriente).reduce((s, p) => s + p.monto, 0)}
              />
            </div>
          )}
          {!devolver && efectivoACobrar > 0 && (
            <label className="campo" style={{ marginTop: 12, marginBottom: 0 }}>
              <span>Paga en efectivo con… (para calcular el vuelto)</span>
              <input className="input num" type="number" inputMode="decimal" min="0" placeholder={String(efectivoACobrar)} value={pagaCon} onChange={(e) => setPagaCon(e.target.value)} />
            </label>
          )}
          {vuelto > 0 && (
            <div className="total-grande" style={{ marginTop: 8 }}>
              <span>Vuelto</span>
              <span className="num">{plata(vuelto)}</span>
            </div>
          )}
        </section>
      )}

      <label className="campo" style={{ marginTop: 14 }}>
        <span>Nota (opcional)</span>
        <input className="input" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: cliente Laura, se lleva para regalo" />
      </label>

      <Aviso>{error}</Aviso>
      <button type="button" className="btn btn--acento btn--ancho btn--grande" onClick={confirmar} aria-busy={guardando} disabled={guardando || !medios || pasaTope || falta !== 0 || faltaPlan || faltaCuenta || faltaCliente}>
        {guardando
          ? 'Registrando…'
          : faltaPlan
            ? 'Elegí tarjeta y cuotas'
          : faltaCuenta
            ? 'Elegí a qué cuenta llegó'
            : faltaCliente
              ? 'Elegí el cliente'
          : devolver
            ? `Registrar devolución de ${plata(-total)}`
            : carrito.devuelto > 0
              ? total === 0
                ? 'Registrar cambio (sin diferencia)'
                : `Registrar cambio y cobrar ${plata(total + recargoTarjeta)}`
              : `Registrar venta de ${plata(total + recargoTarjeta)}`}
      </button>
    </Hoja>
  );
}

/** Detalle de una venta: cambio/devolución o anulación. */
function DetalleVenta({ id, puede, onCerrar, onCambio, onAnulada }) {
  const carrito = useCarrito();
  const [venta, setVenta] = useState(null);
  const [error, setError] = useState(null);
  const [modo, setModo] = useState(null); // 'cambio' | 'anular'
  const [vuelven, setVuelven] = useState({});
  const [motivo, setMotivo] = useState('');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    api(`/ventas/${id}`).then(setVenta).catch((e) => setError(e.message));
  }, [id]);

  const marcarCambio = () => {
    let n = 0;
    for (const it of venta.items) {
      const c = vuelven[it.id] || 0;
      if (c <= 0) continue;
      n += c;
      carrito.agregar(
        {
          devolucion: true,
          ventaItemId: it.id,
          ventaId: venta.id,
          varianteId: it.varianteId,
          codigo: it.codigo,
          nombre: it.descripcion,
          detalle: 'al precio que pagó',
          precio: it.precioPagado,
          max: it.sePuedeDevolver,
          foto: null,
        },
        c
      );
    }
    onCambio(n);
  };

  const anular = async () => {
    setGuardando(true);
    setError(null);
    try {
      await api(`/ventas/${id}/anular`, { metodo: 'POST', datos: { motivo } });
      onAnulada();
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };

  const devolvibles = venta ? venta.items.filter((i) => i.sePuedeDevolver > 0) : [];
  const elegidas = Object.values(vuelven).reduce((s, n) => s + n, 0);

  return (
    <Hoja titulo={`Venta #${id}`} onCerrar={onCerrar} bloqueada={guardando}>
      <Aviso>{error}</Aviso>
      {!venta && !error && <div className="cargando">Cargando…</div>}
      {venta && (
        <>
          <div className="muy-tenue" style={{ marginBottom: 8 }}>
            {fechaHora(venta.fecha)}
            {venta.usuario && ` · ${venta.usuario}`}
            {venta.nota && ` · ${venta.nota}`}
          </div>
          {venta.anulada && (
            <div className="aviso aviso--error" style={{ marginTop: 0 }}>
              Anulada {venta.anuladaPor ? `por ${venta.anuladaPor} ` : ''}el {fechaHora(venta.anuladaEn)}: {venta.motivoAnulacion}
            </div>
          )}
          <ul className="lista">
            {venta.items.map((i) => (
              <li key={i.id} style={{ flexWrap: 'wrap' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div>
                    {i.cantidad < 0 ? `↩ Devolvió ${-i.cantidad}` : `${i.cantidad}×`} <span className="codigo">{i.codigo}</span>
                  </div>
                  <div className="muy-tenue">
                    {i.descripcion}
                    {i.devuelto > 0 && ` · ya devolvió ${i.devuelto}`}
                  </div>
                </div>
                <span className="num">{plata(i.subtotal)}</span>
                {modo === 'cambio' && i.sePuedeDevolver > 0 && (
                  <div style={{ flex: '1 0 100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <span className="muy-tenue">Vuelven (pagó {plata(i.precioPagado)} c/u)</span>
                    <div style={{ width: 150 }}>
                      <Paso valor={vuelven[i.id] || 0} max={i.sePuedeDevolver} onCambiar={(n) => setVuelven({ ...vuelven, [i.id]: n })} etiqueta={`Cuántas vuelven de ${i.codigo}`} />
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <dl className="cuentas">
            {venta.descuento > 0 && (
              <>
                <dt>Descuento</dt>
                <dd className="num">− {plata(venta.descuento)}</dd>
              </>
            )}
            {venta.recargo > 0 && (
              <>
                <dt>Recargo</dt>
                <dd className="num">+ {plata(venta.recargo)}</dd>
              </>
            )}
            <dt>
              <strong>Total</strong>
            </dt>
            <dd className="num">
              <strong>{plata(venta.total)}</strong>
            </dd>
            {venta.cliente && (
              <>
                <dt className="muy-tenue">Cliente</dt>
                <dd className="muy-tenue">{venta.cliente.nombre}</dd>
              </>
            )}
            {venta.pagos.map((p, n) => (
              <span key={n} style={{ display: 'contents' }}>
                <dt className="muy-tenue">
                  {p.medio}
                  {textoPlan(p)}
                  {p.cuenta && ` · ${p.cuenta}`}
                </dt>
                <dd className="num muy-tenue">{plata(p.monto)}</dd>
              </span>
            ))}
          </dl>

          {!venta.anulada && !modo && (
            <div className="botonera" style={{ marginTop: 14 }}>
              {devolvibles.length > 0 && puede('vender') && (
                <button type="button" className="btn" onClick={() => setModo('cambio')}>
                  Cambio o devolución
                </button>
              )}
              {puede('anular_ventas') && (
                <button type="button" className="btn btn--peligro" onClick={() => setModo('anular')}>
                  Anular venta
                </button>
              )}
            </div>
          )}
          {modo === 'cambio' && (
            <>
              <p className="muy-tenue">Marcá qué prendas vuelven. Después, en Vender, agregás lo que se lleva (si se lleva algo) y cobrás o devolvés la diferencia.</p>
              <button type="button" className="btn btn--acento btn--ancho btn--grande" disabled={elegidas === 0} onClick={marcarCambio}>
                Pasar {elegidas || ''} a la venta
              </button>
            </>
          )}
          {modo === 'anular' && (
            <>
              {venta.cambiosPosteriores.length > 0 ? (
                <Aviso>Esta venta tiene cambios o devoluciones (venta #{venta.cambiosPosteriores.join(', #')}). Anulá primero esos.</Aviso>
              ) : (
                <>
                  <p className="muy-tenue">
                    Anular es para ventas cargadas por error: el stock vuelve y se anota la salida de la plata. Si el cliente devolvió algo, usá “Cambio o devolución”.
                  </p>
                  <label className="campo">
                    <span>¿Por qué se anula?</span>
                    <input className="input" maxLength={200} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: se cargó dos veces" />
                  </label>
                  <button type="button" className="btn btn--ancho btn--grande btn--peligro" disabled={!motivo.trim() || guardando} onClick={anular}>
                    {guardando ? 'Anulando…' : 'Anular venta'}
                  </button>
                </>
              )}
            </>
          )}
        </>
      )}
    </Hoja>
  );
}
