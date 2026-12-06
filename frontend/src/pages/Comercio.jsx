import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, useTostada } from '../components/Comunes';

/** Datos del local (los ve el cliente en la tienda online) y formas de pago. */
export default function Comercio() {
  const { slug } = useParams();
  const { sesion } = useSesion();
  const [datos, setDatos] = useState(null);
  const [medios, setMedios] = useState([]);
  const [nuevoMedio, setNuevoMedio] = useState('');
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [tostada, avisar] = useTostada();
  const tienda = Boolean(sesion.funcionalidades.tienda_online);
  const urlTienda = `${window.location.origin}/t/${slug}`;

  const cargarMedios = () => api('/medios-pago', { query: { todos: 1 } }).then(setMedios);
  useEffect(() => {
    api('/comercio').then(setDatos).catch((e) => setError(e.message));
    cargarMedios();
  }, []);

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
      <Barra titulo="Datos del local" atras={`/c/${slug}/mas`} />
      <main className="contenido" style={{ paddingTop: 14 }}>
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
                <a className="btn" href={`/t/${slug}`} target="_blank" rel="noreferrer">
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
              <span>Presentación (aparece arriba en la tienda)</span>
              <textarea className="input" rows={3} maxLength={600} value={datos.presentacion || ''} onChange={(e) => setDatos({ ...datos, presentacion: e.target.value })} />
            </label>
            <button type="submit" className="btn btn--primario btn--ancho" disabled={guardando}>
              {guardando ? 'Guardando…' : 'Guardar datos'}
            </button>
          </form>
        )}

        <section className="seccion tarjeta">
          <h2>Formas de pago</h2>
          <p className="muy-tenue" style={{ margin: '4px 0 8px' }}>
            Las que aparecen al cobrar. La marcada como efectivo es la que se controla al cerrar la caja. Las que no uses, apagalas (no se borran para no perder el historial).
          </p>
          <ul className="lista">
            {medios.map((m) => (
              <li key={m.id}>
                <div style={{ flex: 1, opacity: m.activo ? 1 : 0.5 }}>
                  {m.nombre}
                  {m.esEfectivo && <span className="badge" style={{ marginLeft: 8 }}>Efectivo</span>}
                </div>
                <label className="interruptor" style={{ padding: 0 }}>
                  <span className="muy-tenue">{m.activo ? 'Se usa' : 'Apagada'}</span>
                  <input type="checkbox" checked={m.activo} onChange={(e) => cambiarMedio(m, { activo: e.target.checked })} aria-label={`Usar ${m.nombre}`} />
                </label>
              </li>
            ))}
          </ul>
          <form
            style={{ display: 'flex', gap: 8, marginTop: 10 }}
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await api('/medios-pago', { metodo: 'POST', datos: { nombre: nuevoMedio } });
                setNuevoMedio('');
                cargarMedios();
              } catch (err) {
                setError(err.message);
              }
            }}
          >
            <input className="input" placeholder="Nueva (ej. Cuenta DNI)" maxLength={40} value={nuevoMedio} onChange={(e) => setNuevoMedio(e.target.value)} />
            <button type="submit" className="btn" disabled={!nuevoMedio.trim()}>
              Agregar
            </button>
          </form>
        </section>
      </main>
      {tostada}
    </>
  );
}
