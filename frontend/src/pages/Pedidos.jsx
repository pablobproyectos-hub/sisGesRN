import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { fechaHora, plata } from '../lib/formato';
import { Barra } from '../components/Layout';
import { Aviso, Chip, EstadoVacio, useTostada } from '../components/Comunes';
import { IconoCarrito } from '../components/Iconos';
import ConfirmarModal from '../components/ConfirmarModal';
import CuentaDelCliente from '../components/CuentaDelCliente';
import PlanTarjeta, { pidePlan, planElegido, recargoDePlan } from '../components/PlanTarjeta';

const ESTADOS = { pendiente: 'Pendiente de pago', pagado: 'Pagado', entregado: 'Entregado', cancelado: 'Cancelado', vencido: 'Vencido' };

/** Pide cómo se cobró el pedido: así entra en la caja y en las estadísticas como una venta más. */
function CobrarPedido({ pedido, onCerrar, onCobrar }) {
  const [medios, setMedios] = useState(null);
  const [cuentas, setCuentas] = useState([]);
  const [medioId, setMedioId] = useState(null);
  const [cuentaId, setCuentaId] = useState(pedido.cuentaDestinoId || null); // la del alias que se le mostró
  const [guardando, setGuardando] = useState(false);
  const [parcial, setParcial] = useState(false); // paga una parte; el resto queda en cuenta corriente
  const [entrega, setEntrega] = useState('');
  const [cliente, setCliente] = useState(null);
  const [plan, setPlan] = useState(null); // { tarjeta, cuotas }
  const [hayFiado, setHayFiado] = useState(false);
  useEffect(() => {
    api('/medios-pago').then((l) => {
      const ok = l.filter((m) => m.activo !== false && !m.esCuentaCorriente);
      setMedios(ok);
      setHayFiado(l.some((m) => m.activo !== false && m.esCuentaCorriente));
      const sugerido = pedido.medioPago === 'transferencia' && ok.find((m) => m.pideCuenta);
      setMedioId((sugerido || ok.find((m) => !m.esEfectivo) || ok[0] || {}).id ?? null);
    }).catch(() => setMedios([]));
    api('/cuentas-destino').then((l) => setCuentas(l.filter((c) => c.activo !== false))).catch(() => {});
  }, []);
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && !guardando && onCerrar();
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [guardando, onCerrar]);
  const medio = (medios || []).find((m) => m.id === medioId);
  const pideCuenta = Boolean(medio?.pideCuenta) && cuentas.length > 0;
  const entregaN = parcial ? Number(entrega) || 0 : pedido.total;
  const resto = Math.round((pedido.total - entregaN) * 100) / 100;
  const entregaOk = entregaN > 0 && resto >= 0;
  const conPlan = pidePlan(medio);
  const recargo = conPlan ? recargoDePlan(medio, entregaN, plan) : 0;
  const faltaPlan = conPlan && !planElegido(medio, plan);
  const listo = medioId && entregaOk && !faltaPlan && (!pideCuenta || cuentaId) && (!parcial || resto === 0 || cliente);
  const confirmar = async () => {
    setGuardando(true);
    try { await onCobrar({
        medioPagoId: medioId,
        cuentaDestinoId: pideCuenta ? cuentaId : undefined,
        entrega: parcial ? entregaN : undefined,
        clienteId: parcial && resto > 0 ? cliente.id : undefined,
        ...(conPlan && plan),
      }); } finally { setGuardando(false); }
  };
  return createPortal(
    <div className="confirma-fondo" onMouseDown={(e) => e.target === e.currentTarget && !guardando && onCerrar()}>
      <div className="confirma confirma--cobro" role="dialog" aria-modal="true" aria-labelledby="cobro-titulo">
        <h2 id="cobro-titulo" className="confirma__titulo">Cobrar pedido N° {String(pedido.numero).padStart(5, '0')}</h2>
        <p className="confirma__texto">Entra en la caja de hoy y en las estadísticas como una venta de {plata(pedido.total + recargo)}{recargo > 0 && ` (${plata(recargo)} de recargo de tarjeta)`}. ¿Cómo te pagaron?</p>
        {!medios && <div className="cargando">Cargando…</div>}
        {medios && hayFiado && (
          <div className="chips cobro-chips" role="radiogroup" aria-label="Cuánto paga">
            <Chip activo={!parcial} onClick={() => setParcial(false)}>Paga todo</Chip>
            <Chip activo={parcial} onClick={() => setParcial(true)}>Paga una parte</Chip>
          </div>
        )}
        {parcial && (
          <label className="campo" style={{ marginTop: 14, marginBottom: 0 }}>
            <span>¿Cuánto entrega ahora?</span>
            <input className="input input--precio num" type="number" inputMode="decimal" min="0" max={pedido.total} step="any" autoFocus value={entrega} onChange={(e) => setEntrega(e.target.value)} placeholder="$ 0" />
          </label>
        )}
        {parcial && entrega !== '' && (
          <p className={entregaOk ? 'confirma__texto' : 'texto-alerta'}>
            {!entregaOk ? `Tiene que ser mayor que cero y hasta ${plata(pedido.total)}.` : resto > 0 ? `Queda debiendo ${plata(resto)}.` : 'Con eso paga todo: no queda deuda.'}
          </p>
        )}
        {medios && (
          <div className="chips cobro-chips" role="radiogroup" aria-label="Forma de pago">
            {medios.map((m) => <Chip key={m.id} activo={medioId === m.id} onClick={() => { setMedioId(m.id); setCuentaId(null); setPlan(null); }}>{m.nombre}</Chip>)}
          </div>
        )}
        {conPlan && entregaOk && <PlanTarjeta medio={medio} base={entregaN} valor={plan} onElegir={setPlan} />}
        {pideCuenta && (
          <>
            <p className="confirma__texto" style={{ marginTop: 14 }}>¿A qué cuenta llegó?</p>
            <div className="chips cobro-chips" role="radiogroup" aria-label="Cuenta">
              {cuentas.map((c) => <Chip key={c.id} activo={cuentaId === c.id} onClick={() => setCuentaId(c.id)}>{c.nombre}</Chip>)}
            </div>
          </>
        )}
        {parcial && entregaOk && resto > 0 && (
          <div style={{ marginTop: 14 }}>
            <CuentaDelCliente cliente={cliente} onElegir={setCliente} resto={resto} sugerido={{ nombre: pedido.cliente.nombre, dni: pedido.cliente.dni || '', telefono: pedido.cliente.telefono }} />
          </div>
        )}
        <div className="confirma__botones">
          <button type="button" className="btn btn--grande" onClick={onCerrar} disabled={guardando}>Volver</button>
          <button type="button" className="btn btn--primario btn--grande" onClick={confirmar} disabled={!listo || guardando}>{guardando ? 'Un momento…' : 'Marcar pagado'}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Pedidos que llegan de la tienda online: marcar pagado, entregado o cancelar (libera el stock). */
export default function Pedidos() {
  const { slug } = useParams();
  const [lista, setLista] = useState(null);
  const [filtro, setFiltro] = useState('activos');
  const [error, setError] = useState(null);
  const [tostada, avisar] = useTostada();
  useEffect(() => {
    const leer = () => document.visibilityState === 'visible' && api('/pedidos').then((l) => { setLista(l); window.dispatchEvent(new Event('rn-pedidos-cambiaron')); }).catch((e) => setError(e.message));
    leer();
    const t = setInterval(leer, 30000);
    return () => clearInterval(t);
  }, []);
  const [aCancelar, setACancelar] = useState(null);
  const [aCobrar, setACobrar] = useState(null);
  const accion = async (p, que, datos) => {
    setError(null);
    try {
      setLista(await api(`/pedidos/${p.numero}/${que}`, { metodo: 'POST', datos }));
      window.dispatchEvent(new Event('rn-pedidos-cambiaron'));
      avisar('Listo');
    } catch (e) {
      setError(e.message);
    }
  };
  const visibles = (lista || []).filter((p) => (filtro === 'todos' ? true : filtro === 'activos' ? ['pendiente', 'pagado'].includes(p.estado) : filtro === 'cerrados' ? ['cancelado', 'vencido', 'entregado'].includes(p.estado) : p.estado === filtro));
  return (
    <>
      <Barra titulo="Pedidos online" atras={`/panel`} />
      <main className="contenido" style={{ paddingTop: 14, paddingBottom: 30 }}>
        <div className="chips chips--fila">
          {[['activos', 'Por atender'], ['pendiente', 'Esperan pago'], ['pagado', 'Para entregar'], ['cerrados', 'Cerrados'], ['todos', 'Todos']].map(([k, t]) => (
            <Chip key={k} activo={filtro === k} onClick={() => setFiltro(k)}>{t}</Chip>
          ))}
        </div>
        <Aviso>{error}</Aviso>
        {lista && visibles.length === 0 && <EstadoVacio icono={<IconoCarrito />} titulo="No hay pedidos acá">Cuando alguien compre en la tienda, aparece en esta lista.</EstadoVacio>}
        <div className="lista-filas" style={{ marginTop: 14 }}>
          {visibles.map((p) => (
            <article key={p.numero} className={`tarjeta pedido-fila pedido--${p.estado}`}>
              <header className="pedido-fila__cabeza">
                <strong className="num">N° {String(p.numero).padStart(5, '0')}</strong>
                <span className="badge badge--pedido">{ESTADOS[p.estado]}</span>
              </header>
              <p className="muy-tenue">{fechaHora(p.fecha)} · {p.cliente.nombre}{p.cliente.dni && ` · DNI ${p.cliente.dni}`} · <a href={`https://wa.me/${p.cliente.telefono.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">{p.cliente.telefono}</a></p>
              <ul className="pedido-fila__items">
                {p.items.map((i) => (
                  <li key={i.codigo}><span>{i.cantidad} × {i.descripcion} <span className="muy-tenue">{[i.talle, i.color].filter(Boolean).join(' · ')}</span></span><span className="num">{plata(i.subtotal)}</span></li>
                ))}
              </ul>
              {p.medioPago === 'transferencia' && <p className="tenue">Paga por transferencia{p.aliasPago ? <> al alias <strong>{p.aliasPago}</strong></> : ': falta pasarle el alias'}</p>}
              {p.medioPago === 'local' && <p className="tenue">Reservó: paga en el local</p>}
              {p.nota && <p className="tenue">“{p.nota}”</p>}
              {p.aCuenta > 0 && <p className="texto-alerta">Pagó una parte: quedó debiendo {plata(p.aCuenta)}.</p>}
              <div className="pedido-fila__pie">
                <strong className="num">{plata(p.total)}</strong>
                <div className="botonera">
                  {p.estado === 'pendiente' && <button type="button" className="btn btn--primario btn--chico" onClick={() => setACobrar(p)}>Marcar pagado</button>}
                  {p.estado === 'pagado' && <button type="button" className="btn btn--primario btn--chico" onClick={() => accion(p, 'entregado')}>Marcar entregado</button>}
                  {['pendiente', 'pagado'].includes(p.estado) && <button type="button" className="btn btn--chico btn--peligro" onClick={() => setACancelar(p)}>Cancelar</button>}
                </div>
              </div>
            </article>
          ))}
        </div>
      </main>
      {aCancelar && (
        <ConfirmarModal
          titulo={`¿Cancelar el pedido N° ${String(aCancelar.numero).padStart(5, '0')}?`}
          texto={aCancelar.estado === 'pagado' ? 'Las prendas vuelven al stock y se anula la venta: la plata sale de la caja. Esto no se puede deshacer.' : 'Las prendas vuelven al stock. Esto no se puede deshacer.'}
          confirmar="Cancelar pedido"
          cancelar="Volver"
          onConfirmar={async () => { await accion(aCancelar, 'cancelar'); setACancelar(null); }}
          onCerrar={() => setACancelar(null)}
        />
      )}
      {aCobrar && <CobrarPedido pedido={aCobrar} onCerrar={() => setACobrar(null)} onCobrar={async (datos) => { await accion(aCobrar, 'pagado', datos); setACobrar(null); }} />}
      {tostada}
    </>
  );
}
