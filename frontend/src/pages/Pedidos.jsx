import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { fechaHora, plata } from '../lib/formato';
import { Barra } from '../components/Layout';
import { Aviso, Chip, EstadoVacio, useTostada } from '../components/Comunes';
import { IconoCarrito } from '../components/Iconos';
import ConfirmarModal from '../components/ConfirmarModal';

const ESTADOS = { pendiente: 'Pendiente de pago', pagado: 'Pagado', entregado: 'Entregado', cancelado: 'Cancelado', vencido: 'Vencido' };
const CLASE = { pendiente: 'badge--alerta', pagado: 'badge--ok', entregado: 'badge--ok', cancelado: 'badge--error', vencido: 'badge--error' };

/** Pide cómo se cobró el pedido: así entra en la caja y en las estadísticas como una venta más. */
function CobrarPedido({ pedido, onCerrar, onCobrar }) {
  const [medios, setMedios] = useState(null);
  const [cuentas, setCuentas] = useState([]);
  const [medioId, setMedioId] = useState(null);
  const [cuentaId, setCuentaId] = useState(null);
  const [guardando, setGuardando] = useState(false);
  useEffect(() => {
    api('/medios-pago').then((l) => {
      const ok = l.filter((m) => m.activo !== false && !m.esCuentaCorriente);
      setMedios(ok);
      setMedioId((ok.find((m) => !m.esEfectivo) || ok[0] || {}).id ?? null);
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
  const listo = medioId && (!pideCuenta || cuentaId);
  const confirmar = async () => {
    setGuardando(true);
    try { await onCobrar({ medioPagoId: medioId, cuentaDestinoId: pideCuenta ? cuentaId : undefined }); } finally { setGuardando(false); }
  };
  return createPortal(
    <div className="confirma-fondo" onMouseDown={(e) => e.target === e.currentTarget && !guardando && onCerrar()}>
      <div className="confirma confirma--cobro" role="dialog" aria-modal="true" aria-labelledby="cobro-titulo">
        <h2 id="cobro-titulo" className="confirma__titulo">Cobrar pedido N° {String(pedido.numero).padStart(5, '0')}</h2>
        <p className="confirma__texto">Entra en la caja de hoy y en las estadísticas como una venta de {plata(pedido.total)}. ¿Cómo te pagaron?</p>
        {!medios && <div className="cargando">Cargando…</div>}
        {medios && (
          <div className="chips cobro-chips" role="radiogroup" aria-label="Forma de pago">
            {medios.map((m) => <Chip key={m.id} activo={medioId === m.id} onClick={() => { setMedioId(m.id); setCuentaId(null); }}>{m.nombre}</Chip>)}
          </div>
        )}
        {pideCuenta && (
          <>
            <p className="confirma__texto" style={{ marginTop: 14 }}>¿A qué cuenta llegó?</p>
            <div className="chips cobro-chips" role="radiogroup" aria-label="Cuenta">
              {cuentas.map((c) => <Chip key={c.id} activo={cuentaId === c.id} onClick={() => setCuentaId(c.id)}>{c.nombre}</Chip>)}
            </div>
          </>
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
      <Barra titulo="Pedidos online" atras={`/c/${slug}/mas`} />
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
            <article key={p.numero} className="tarjeta pedido-fila">
              <header className="pedido-fila__cabeza">
                <strong className="num">N° {String(p.numero).padStart(5, '0')}</strong>
                <span className={`badge ${CLASE[p.estado]}`}>{ESTADOS[p.estado]}</span>
              </header>
              <p className="muy-tenue">{fechaHora(p.fecha)} · {p.cliente.nombre} · <a href={`https://wa.me/${p.cliente.telefono.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">{p.cliente.telefono}</a></p>
              <ul className="pedido-fila__items">
                {p.items.map((i) => (
                  <li key={i.codigo}><span>{i.cantidad} × {i.descripcion} <span className="muy-tenue">{[i.talle, i.color].filter(Boolean).join(' · ')}</span></span><span className="num">{plata(i.subtotal)}</span></li>
                ))}
              </ul>
              {p.nota && <p className="tenue">“{p.nota}”</p>}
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
