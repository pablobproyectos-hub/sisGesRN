import { useEffect, useState } from 'react';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, EstadoVacio, Hoja, useTostada } from '../components/Comunes';
import { IconoCerrar, IconoMas } from '../components/Iconos';

/** Datos del local (los ve el cliente en la tienda online), formas de pago y cuentas de transferencias. */
export default function Comercio() {
  const { slug } = useParams();
  const { sesion } = useSesion();
  const [datos, setDatos] = useState(null);
  const [medios, setMedios] = useState([]);
  const [hoja, setHoja] = useState(null);
  const [cuentas, setCuentas] = useState([]);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [tostada, avisar] = useTostada();
  const tienda = Boolean(sesion.funcionalidades.tienda_online);
  const urlTienda = `${window.location.origin}/`;

  const cargarMedios = () => api('/medios-pago', { query: { todos: 1 } }).then(setMedios);
  const cargarCuentas = () => api('/cuentas-destino', { query: { todas: 1 } }).then(setCuentas);
  useEffect(() => {
    api('/comercio').then(setDatos).catch((e) => setError(e.message));
    cargarMedios();
    cargarCuentas();
  }, []);

  const guardarCuenta = async (id, datosCuenta) => {
    setError(null);
    try {
      await api(id ? `/cuentas-destino/${id}` : '/cuentas-destino', { metodo: id ? 'PUT' : 'POST', datos: datosCuenta });
      await cargarCuentas();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  };

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      setDatos(await api('/comercio', { metodo: 'PUT', datos }));
      avisar('Datos guardados');
    } catch (err) {
      setError(err.message);
    } finally {
      setGuardando(false);
    }
  };

  const cambiarMedio = async (m, cambios) => {
    try {
      await api(`/medios-pago/${m.id}`, { metodo: 'PUT', datos: { nombre: m.nombre, ...cambios } });
      cargarMedios();
    } catch (err) {
      setError(err.message);
    }
  };

  const campo = (clave, etiqueta, props = {}) => (
    <label className="campo">
      <span>{etiqueta}</span>
      <input className="input" value={datos[clave] || ''} onChange={(e) => setDatos({ ...datos, [clave]: e.target.value })} {...props} />
    </label>
  );

  return (
    <>
      <Barra titulo="Datos del local" atras={`/panel/configuracion`} />
      <main className="contenido contenido--columnas" style={{ paddingTop: 14, paddingBottom: 30 }}>
        <Aviso>{error}</Aviso>
        <section className="tarjeta">
          <h2>Tienda online</h2>
          {tienda ? (
            <>
              <p className="tenue">
                Está <strong>prendida</strong>. Los clientes ven los productos con stock, con fotos, talles y precio (nunca costos ni cantidades exactas). Compartí este link en Instagram o WhatsApp:
              </p>
              <div className="codigo" style={{ wordBreak: 'break-all', marginBottom: 10 }}>
                {urlTienda}
              </div>
              <div className="botonera">
                <a className="btn" href={`/`} target="_blank" rel="noreferrer">
                  Ver la tienda
                </a>
                <button
                  type="button"
                  className="btn"
                  onClick={() =>
                    navigator.clipboard
                      ?.writeText(urlTienda)
                      .then(() => avisar('Link copiado'))
                      .catch(() => avisar('No se pudo copiar'))
                  }
                >
                  Copiar link
                </button>
              </div>
            </>
          ) : (
            <p className="tenue" style={{ marginBottom: 0 }}>
              Está <strong>apagada</strong>. Cuando se prenda, vas a tener un catálogo público con los productos que tienen stock y un botón para que te consulten por WhatsApp. La prende el administrador del sistema.
            </p>
          )}
        </section>

        {datos && (
          <form className="seccion tarjeta" onSubmit={guardar}>
            <h2 style={{ marginBottom: 12 }}>Cómo te encuentran</h2>
            {campo('nombre', 'Nombre del local', { required: true, maxLength: 80 })}
            {campo('whatsapp', 'WhatsApp (con código de área)', { inputMode: 'tel', placeholder: '+54 9 11 1234-5678', maxLength: 30 })}
            {campo('instagram', 'Instagram', { placeholder: '@tu.local', maxLength: 60 })}
            {campo('direccion', 'Dirección', { placeholder: 'Av. Siempre Viva 742, Local 3', maxLength: 160 })}
            {campo('horario', 'Horario', { placeholder: 'Lunes a sábados de 10 a 20', maxLength: 160 })}
            <label className="campo">
              <span>Días para pagar lo que se compra a cuenta</span>
              <input className="input num" type="number" inputMode="numeric" min="1" max="365" value={datos.plazoCuentaDias ?? 30} onChange={(e) => setDatos({ ...datos, plazoCuentaDias: Number(e.target.value) })} />
            </label>
            <label className="campo">
              <span>Presentación (aparece arriba en la tienda)</span>
              <textarea className="input" rows={3} maxLength={600} value={datos.presentacion || ''} onChange={(e) => setDatos({ ...datos, presentacion: e.target.value })} />
            </label>
            <button type="submit" className="btn btn--primario btn--ancho" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar datos'}
            </button>
          </form>
        )}

        <section className="seccion">
          <div className="lista-cabeza">
            <h2>Formas de pago</h2>
            <button type="button" className="btn btn--acento btn--chico2" onClick={() => setHoja({ clase: 'medio' })}>
              <IconoMas /> Nueva
            </button>
          </div>
          <p className="muy-tenue" style={{ margin: '0 2px 12px' }}>
            Las que aparecen al cobrar. La marcada como efectivo es la que se controla al cerrar la caja. Las que no uses, apagalas: no se borran para no perder el historial.
          </p>
          <div className="lista-filas">
            {medios.map((m) => (
              <div key={m.id} className={`fila-config${m.activo ? '' : ' fila-config--apagada'}`}>
                <button type="button" className="fila-config__cuerpo" onClick={() => setHoja({ clase: 'medio', id: m.id })}>
                  <span className="fila-config__texto">
                    <strong>{m.nombre}</strong>
                    <small>{m.esEfectivo ? 'Efectivo · se controla en la caja' : m.esCuentaCorriente ? 'Fiado · cuenta corriente' : m.pideCuenta ? 'Pregunta a qué cuenta llegó' : 'Cobro directo'}
                      {m.planes?.length > 0 && ' · con cuotas'}</small>
                  </span>
                </button>
                <label className="interruptor interruptor--solo" aria-label={`Usar ${m.nombre}`}>
                  <input type="checkbox" checked={m.activo} onChange={(e) => cambiarMedio(m, { activo: e.target.checked })} />
                </label>
              </div>
            ))}
          </div>
        </section>

        <section className="seccion">
          <div className="lista-cabeza">
            <h2>Cuentas para transferencias</h2>
            <button type="button" className="btn btn--acento btn--chico2" onClick={() => setHoja({ clase: 'cuenta' })}>
              <IconoMas /> Nueva
            </button>
          </div>
          <p className="muy-tenue" style={{ margin: '0 2px 12px' }}>
            Donde te pueden transferir (Mercado Pago, bancos, Cuenta DNI…). Al cobrar se elige a cuál llegó y en la caja ves cuánto entró en cada una. Los alias de las cuentas marcadas para la tienda online se van turnando entre los clientes.
          </p>
          {cuentas.length === 0 ? (
            <EstadoVacio icono={<IconoMas />} titulo="Todavía no cargaste ninguna">Tocá “Nueva” para agregar la primera.</EstadoVacio>
          ) : (
            <div className="lista-filas">
              {cuentas.map((c) => (
                <div key={c.id} className={`fila-config${c.activo ? '' : ' fila-config--apagada'}`}>
                  <button type="button" className="fila-config__cuerpo" onClick={() => setHoja({ clase: 'cuenta', id: c.id })}>
                    <span className="fila-config__texto">
                      <strong>{c.nombre}</strong>
                      <small>{c.detalle || 'Sin alias ni CBU'}{tienda && c.detalle && c.enTienda && ' · se muestra en la tienda'}</small>
                    </span>
                  </button>
                  <label className="interruptor interruptor--solo" aria-label={`Usar ${c.nombre}`}>
                    <input type="checkbox" checked={c.activo} onChange={(e) => guardarCuenta(c.id, { activo: e.target.checked })} />
                  </label>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
      {hoja?.clase === 'medio' && (
        <HojaMedio
          medio={medios.find((m) => m.id === hoja.id)}
          onCerrar={() => setHoja(null)}
          onGuardar={async (cambios) => {
            try {
              const m = medios.find((x) => x.id === hoja.id);
              await api(m ? `/medios-pago/${m.id}` : '/medios-pago', { metodo: m ? 'PUT' : 'POST', datos: m ? { ...cambios } : { nombre: cambios.nombre } });
              await cargarMedios();
              avisar(m ? 'Guardado' : 'Forma de pago agregada');
              return true;
            } catch (err) {
              setError(err.message);
              return false;
            }
          }}
        />
      )}
      {hoja?.clase === 'cuenta' && (
        <HojaCuenta
          cuenta={cuentas.find((c) => c.id === hoja.id)}
          onCerrar={() => setHoja(null)}
          onGuardar={async (d) => {
            const ok = await guardarCuenta(hoja.id || null, d);
            if (ok) avisar(hoja.id ? 'Guardado' : 'Cuenta agregada');
            return ok;
          }}
        />
      )}
      {tostada}
    </>
  );
}

function HojaMedio({ medio, onGuardar, onCerrar }) {
  const nuevo = !medio;
  const [nombre, setNombre] = useState(medio?.nombre || '');
  const [pideCuenta, setPideCuenta] = useState(Boolean(medio?.pideCuenta));
  const [planes, setPlanes] = useState(medio?.planes || []);
  const cambiarPlan = (i, clave, valor) => setPlanes(planes.map((p, n) => (n === i ? { ...p, [clave]: valor } : p)));
  const [guardando, setGuardando] = useState(false);
  const fijo = medio && (medio.esEfectivo || medio.esCuentaCorriente);
  return (
    <Hoja titulo={nuevo ? 'Nueva forma de pago' : medio.nombre} onCerrar={onCerrar}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setGuardando(true);
          const ok = await onGuardar({ nombre: nombre.trim(), pideCuenta, activo: medio?.activo, planes: nuevo || fijo ? undefined : planes });
          setGuardando(false);
          if (ok) onCerrar();
        }}
      >
        <label className="campo">
          <span>Nombre</span>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={40} placeholder="Ej. Cuenta DNI" autoFocus={nuevo} />
        </label>
        {medio?.esEfectivo && <p className="muy-tenue">Es el efectivo: lo que se cuenta al cerrar la caja.</p>}
        {medio?.esCuentaCorriente && <p className="muy-tenue">Es el fiado: queda anotado en la cuenta corriente del cliente.</p>}
        {!nuevo && !fijo && (
          <div className="grupo-interruptores">
            <label className="interruptor interruptor--fila">
              <span>Preguntar a qué cuenta llegó</span>
              <input type="checkbox" checked={pideCuenta} onChange={(e) => setPideCuenta(e.target.checked)} />
            </label>
          </div>
        )}
        {!nuevo && !fijo && (
          <fieldset className="planes">
            <legend className="etiqueta-campo">Tarjetas y cuotas</legend>
            <p className="muy-tenue">Para débito y crédito. Al cobrar se elige la tarjeta y las cuotas, y se suma el recargo solo.</p>
            {planes.length > 0 && (
              <div className="planes__fila muy-tenue" aria-hidden="true">
                <span>Tarjeta</span>
                <span>Cuotas</span>
                <span>Recargo %</span>
              </div>
            )}
            {planes.map((p, i) => (
              <div key={i} className="planes__fila">
                <input className="input" value={p.tarjeta} maxLength={40} placeholder="Visa" aria-label="Tarjeta" required onChange={(e) => cambiarPlan(i, 'tarjeta', e.target.value)} />
                <input className="input num" type="number" inputMode="numeric" min="1" max="60" value={p.cuotas} aria-label="Cuotas" required onChange={(e) => cambiarPlan(i, 'cuotas', e.target.value)} />
                <input className="input num" type="number" inputMode="decimal" min="0" max="500" step="any" value={p.recargo} placeholder="0" aria-label="Recargo en porcentaje" onChange={(e) => cambiarPlan(i, 'recargo', e.target.value)} />
                <button type="button" className="icono-btn" aria-label="Quitar" onClick={() => setPlanes(planes.filter((_, n) => n !== i))}>
                  <IconoCerrar />
                </button>
              </div>
            ))}
            <button type="button" className="btn btn--ancho" onClick={() => setPlanes([...planes, { tarjeta: planes.at(-1)?.tarjeta || '', cuotas: 1, recargo: '' }])}>
              + Agregar tarjeta y cuotas
            </button>
          </fieldset>
        )}
        <button type="submit" className="btn btn--primario btn--ancho" disabled={guardando || !nombre.trim()}>
          {guardando ? 'Guardando…' : nuevo ? 'Agregar' : 'Guardar'}
        </button>
      </form>
    </Hoja>
  );
}

function HojaCuenta({ cuenta, onGuardar, onCerrar }) {
  const nuevo = !cuenta;
  const [nombre, setNombre] = useState(cuenta?.nombre || '');
  const [detalle, setDetalle] = useState(cuenta?.detalle || '');
  const [enTienda, setEnTienda] = useState(cuenta?.enTienda ?? true);
  const [guardando, setGuardando] = useState(false);
  return (
    <Hoja titulo={nuevo ? 'Nueva cuenta' : cuenta.nombre} onCerrar={onCerrar}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setGuardando(true);
          const ok = await onGuardar({ nombre: nombre.trim(), detalle: detalle.trim(), enTienda });
          setGuardando(false);
          if (ok) onCerrar();
        }}
      >
        <label className="campo">
          <span>Nombre</span>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={60} placeholder="Ej. Mercado Pago Laura" autoFocus={nuevo} />
        </label>
        <label className="campo">
          <span>Alias o CBU (opcional)</span>
          <input className="input" value={detalle} onChange={(e) => setDetalle(e.target.value)} maxLength={120} />
        </label>
        <div className="grupo-interruptores">
          <label className="interruptor interruptor--fila">
            <span>Mostrar este alias en la tienda online</span>
            <input type="checkbox" checked={enTienda} onChange={(e) => setEnTienda(e.target.checked)} />
          </label>
        </div>
        <button type="submit" className="btn btn--primario btn--ancho" disabled={guardando || !nombre.trim()}>
          {guardando ? 'Guardando…' : nuevo ? 'Agregar cuenta' : 'Guardar'}
        </button>
      </form>
    </Hoja>
  );
}
