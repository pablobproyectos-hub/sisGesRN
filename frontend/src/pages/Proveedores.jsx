import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { Barra } from '../components/Layout';
import { Aviso, Chip, EstadoVacio, Hoja, useTostada } from '../components/Comunes';
import { IconoMas, IconoProveedor } from '../components/Iconos';

/**
 * Proveedores: a quién le comprás, cuánto le debés y cómo pagarle. Cada pago sale de la caja
 * y se descuenta de las compras más viejas que todavía se deben.
 */
export default function Proveedores() {
  const { slug } = useParams();
  const [lista, setLista] = useState(null);
  const [error, setError] = useState(null);
  const [editar, setEditar] = useState(null); // { id?, nombre, telefono, notas }
  const [pagar, setPagar] = useState(null);
  const [tostada, avisar] = useTostada();

  const cargar = () => api('/proveedores/saldos').then(setLista).catch((e) => setError(e.message));
  useEffect(() => { cargar(); }, []);

  const deuda = (lista || []).reduce((s, p) => s + p.debe, 0);
  const conDeuda = (lista || []).filter((p) => p.debe > 0).length;

  return (
    <>
      <Barra titulo="Proveedores" atras={`/panel`} acciones={<button type="button" className="btn btn--acento btn--chico2" onClick={() => setEditar({ nombre: '', telefono: '', notas: '' })}><IconoMas /> Nuevo</button>} />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <Aviso>{error}</Aviso>
        {lista && (
          <div className="cifras cifras--prov">
            <div className="cifra">
              <div className="cifra__valor">{plata(deuda)}</div>
              <div className="cifra__nombre">{deuda > 0 ? `le debés a ${conDeuda} ${conDeuda === 1 ? 'proveedor' : 'proveedores'}` : 'estás al día con todos'}</div>
            </div>
            <div className="cifra">
              <div className="cifra__valor">{lista.filter((p) => p.id !== null).length}</div>
              <div className="cifra__nombre">proveedores cargados</div>
            </div>
          </div>
        )}
        {lista && lista.filter((p) => p.id !== null).length === 0 && lista.every((p) => p.compras === 0) && (
          <EstadoVacio icono={<IconoProveedor />} titulo="Todavía no cargaste proveedores" accion={<button type="button" className="btn btn--primario" onClick={() => setEditar({ nombre: '', telefono: '', notas: '' })}>Agregar el primero</button>}>
            Con proveedores cargados podés saber cuánto le debés a cada uno y pagarle desde acá.
          </EstadoVacio>
        )}
        <div className="lista-filas" style={{ marginTop: 14 }}>
          {(lista || []).map((p) => (
            <article key={p.id ?? 'sin'} className={`tarjeta prov${p.activo ? '' : ' prov--apagado'}`}>
              <header className="prov__cabeza">
                <span className="prov__ficha" aria-hidden="true">{p.nombre.charAt(0).toUpperCase()}</span>
                <div className="prov__datos">
                  <strong>{p.nombre}</strong>
                  <span className="muy-tenue">
                    {p.compras} {p.compras === 1 ? 'compra' : 'compras'}
                    {p.telefono ? ` · ${p.telefono}` : ''}
                  </span>
                </div>
                {p.debe > 0 ? <span className="badge badge--alerta">Debés {plata(p.debe)}</span> : <span className="badge badge--ok">Al día</span>}
              </header>
              <dl className="prov__cuentas">
                <div><dt>Comprado</dt><dd className="num">{plata(p.comprado)}</dd></div>
                <div><dt>Pagado</dt><dd className="num">{plata(p.pagado)}</dd></div>
                <div><dt>Falta pagar</dt><dd className="num">{plata(p.debe)}</dd></div>
              </dl>
              <div className="botonera">
                {p.debe > 0 && <button type="button" className="btn btn--primario btn--chico" onClick={() => setPagar(p)}>Pagar</button>}
                {p.id !== null && <button type="button" className="btn btn--chico" onClick={() => setEditar({ id: p.id, nombre: p.nombre, telefono: p.telefono || '', notas: '', activo: p.activo })}>Editar</button>}
                {p.id !== null && p.telefono && <a className="btn btn--chico" href={`https://wa.me/${p.telefono.replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a>}
              </div>
            </article>
          ))}
        </div>
        <p className="muy-tenue" style={{ marginTop: 18 }}>
          Para cargar mercadería nueva andá a <Link to={`/panel/compras`}>Compras</Link>.
        </p>
      </main>
      {editar && <EditarProveedor datos={editar} onCerrar={() => setEditar(null)} onListo={() => { setEditar(null); cargar(); avisar('Guardado'); }} />}
      {pagar && <PagoProveedor proveedor={pagar} onCerrar={() => setPagar(null)} onListo={() => { setPagar(null); cargar(); avisar('Pago anotado: sale de la caja'); }} />}
      {tostada}
    </>
  );
}

function EditarProveedor({ datos, onCerrar, onListo }) {
  const [f, setF] = useState(datos);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await api(f.id ? `/proveedores/${f.id}` : '/proveedores', { metodo: f.id ? 'PUT' : 'POST', datos: { nombre: f.nombre, telefono: f.telefono, notas: f.notas, activo: f.activo } });
      onListo();
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  };
  return (
    <Hoja titulo={f.id ? 'Editar proveedor' : 'Nuevo proveedor'} onCerrar={onCerrar} bloqueada={guardando}>
      <form onSubmit={guardar}>
        <label className="campo"><span>Nombre</span><input className="input" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} maxLength={120} autoFocus /></label>
        <label className="campo"><span>Teléfono (opcional)</span><input className="input" inputMode="tel" value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value })} maxLength={40} /></label>
        <label className="campo"><span>Notas (opcional)</span><input className="input" value={f.notas} onChange={(e) => setF({ ...f, notas: e.target.value })} maxLength={300} placeholder="Ej.: entrega los martes" /></label>
        {f.id && (
          <label className="interruptor"><span>Activo (aparece al registrar compras)</span><input type="checkbox" checked={f.activo !== false} onChange={(e) => setF({ ...f, activo: e.target.checked })} /></label>
        )}
        <Aviso>{error}</Aviso>
        <button type="submit" className="btn btn--primario btn--ancho btn--grande" disabled={!f.nombre.trim() || guardando}>{guardando ? 'Guardando…' : 'Guardar'}</button>
      </form>
    </Hoja>
  );
}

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
    <Hoja titulo={`Pagar a ${proveedor.nombre}`} onCerrar={onCerrar} bloqueada={guardando}>
      <p className="muy-tenue" style={{ marginTop: 0 }}>Hoy le debés {plata(proveedor.debe)}. El pago se descuenta de las compras más viejas.</p>
      <label className="campo"><span>Cuánto le pagás</span><input className="input input--precio num" type="number" inputMode="decimal" min="0" value={monto} onChange={(e) => setMonto(e.target.value)} /></label>
      <div className="chips" style={{ marginBottom: 6 }}>
        <Chip activo={Number(monto) === proveedor.debe} onClick={() => setMonto(proveedor.debe)}>Todo</Chip>
        <Chip activo={Number(monto) === Math.round(proveedor.debe / 2)} onClick={() => setMonto(Math.round(proveedor.debe / 2))}>La mitad</Chip>
      </div>
      <div className="campo"><span>Con qué</span><div className="chips">{medios.map((m) => <Chip key={m.id} activo={medio === m.id} onClick={() => setMedio(m.id)}>{m.nombre}</Chip>)}</div></div>
      <p className="muy-tenue">Después de este pago le seguís debiendo {plata(queda)}.</p>
      <Aviso>{error}</Aviso>
      <button type="button" className="btn btn--acento btn--ancho btn--grande" disabled={guardando || !medio || !(Number(monto) > 0) || Number(monto) > proveedor.debe} onClick={guardar}>
        {guardando ? 'Guardando…' : `Pagar ${plata(Number(monto) || 0)}`}
      </button>
    </Hoja>
  );
}
