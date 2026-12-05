import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { fechaHora, plata } from '../lib/formato';
import { useCarrito } from '../lib/carrito';
import { Barra } from '../components/Layout';
import { Aviso, Hoja, Paso, useTostada } from '../components/Comunes';
import Escaner, { codigoDesdeQr } from '../components/Escaner';
import { IconoBasura, IconoBuscar, IconoQr } from '../components/Iconos';

/**
 * Venta simple: se agregan prendas por código (escrito o escaneado) o desde
 * la ficha, se confirma y el stock baja. Sin descuentos ni medios de pago
 * en esta etapa.
 */
export default function Vender() {
  const { slug } = useParams();
  const carrito = useCarrito();
  const [codigo, setCodigo] = useState('');
  const [opciones, setOpciones] = useState(null); // cuando un código es ambiguo
  const [escanear, setEscanear] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [hecha, setHecha] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [ultimas, setUltimas] = useState([]);
  const [tostada, avisar] = useTostada();

  const cargarUltimas = () => api('/ventas', { query: { limite: 10 } }).then(setUltimas).catch(() => {});
  useEffect(() => {
    cargarUltimas();
  }, []);

  const agregar = (r) => {
    const enCarrito = carrito.items.find((i) => i.varianteId === r.varianteId)?.cantidad || 0;
    if (r.stock - enCarrito <= 0) {
      setError(`No queda stock de ${r.codigo}.`);
      return;
    }
    carrito.agregar({ varianteId: r.varianteId, codigo: r.codigo, nombre: r.nombre, detalle: r.detalle, precio: r.precio, stock: r.stock, foto: r.foto });
    avisar(`${r.codigo} agregado`);
    setCodigo('');
    setOpciones(null);
  };

  const buscarCodigo = async (texto) => {
    setError(null);
    setHecha(null);
    const limpio = texto.trim();
    if (!limpio) return;
    try {
      const res = await api(`/variantes/codigo/${encodeURIComponent(limpio)}`);
      if (res.length === 1) agregar(res[0]);
      else if (res.length > 1) setOpciones(res);
      else setError(`No encontramos el código "${limpio}". Si es solo el número de modelo, buscalo en Productos y tocá el talle y color.`);
    } catch (e) {
      setError(e.message);
    }
  };

  const vender = async () => {
    setGuardando(true);
    setError(null);
    try {
      const venta = await api('/ventas', { metodo: 'POST', datos: { items: carrito.items.map((i) => ({ varianteId: i.varianteId, cantidad: i.cantidad })) } });
      carrito.vaciar();
      setConfirmar(false);
      setHecha(venta);
      cargarUltimas();
    } catch (e) {
      setError(e.message);
      setConfirmar(false);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <>
      <Barra titulo="Vender" />
      <main className={`contenido${carrito.items.length ? ' con-barra-total' : ''}`} style={{ paddingTop: 14 }}>
        <form
          className="buscador"
          onSubmit={(e) => {
            e.preventDefault();
            buscarCodigo(codigo);
          }}
        >
          <IconoBuscar />
          <input
            className="input codigo"
            placeholder="Código (ej. 147MN)"
            aria-label="Código del producto"
            autoCapitalize="characters"
            autoComplete="off"
            enterKeyHint="go"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
          />
          <button type="button" className="icono-btn" aria-label="Escanear QR" onClick={() => setEscanear(true)}>
            <IconoQr />
          </button>
        </form>
        <p className="muy-tenue" style={{ margin: '8px 4px 0' }}>
          Escribí el código y tocá Enter, escaneá el QR, o{' '}
          <Link to={`/c/${slug}`}>buscá en Productos</Link> y tocá la casilla del talle.
        </p>

        {hecha && (
          <div className="aviso aviso--ok">
            <strong>Venta registrada · {plata(hecha.total)}</strong>
            <div style={{ fontSize: '0.9rem', marginTop: 2 }}>El stock ya se descontó.</div>
          </div>
        )}
        <Aviso>{error}</Aviso>

        {carrito.items.length === 0 && !hecha && <div className="vacio">Todavía no agregaste productos.</div>}

        {carrito.items.length > 0 && (
          <ul className="lista tarjeta" style={{ marginTop: 14, padding: '0 14px' }}>
            {carrito.items.map((i) => (
              <li key={i.varianteId} style={{ flexWrap: 'wrap' }}>
                {i.foto ? <img className="miniatura" src={i.foto} alt="" /> : <div className="miniatura" />}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 600, lineHeight: 1.25 }}>{i.nombre}</div>
                  <div className="muy-tenue">
                    <span className="codigo">{i.codigo}</span> · {i.detalle}
                  </div>
                  <div className="num" style={{ marginTop: 2 }}>
                    {plata(i.precio)}
                    {i.cantidad > 1 && <span className="tenue"> · {plata(i.precio * i.cantidad)}</span>}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: '1 0 100%', justifyContent: 'flex-end' }}>
                  <div style={{ width: 150 }}>
                  <Paso valor={i.cantidad} min={1} max={i.stock} onCambiar={(n) => carrito.cambiar(i.varianteId, n)} etiqueta={`Cantidad de ${i.codigo}`} />
                  </div>
                  <button type="button" className="icono-btn" aria-label={`Quitar ${i.codigo}`} onClick={() => carrito.cambiar(i.varianteId, 0)}>
                    <IconoBasura />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {ultimas.length > 0 && (
          <section className="seccion">
            <h2>Últimas ventas</h2>
            <ul className="lista">
              {ultimas.map((v) => (
                <li key={v.id}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {v.items.map((i) => `${i.cantidad > 1 ? `${i.cantidad}× ` : ''}${i.codigo}`).join(', ')}
                    </div>
                    <div className="muy-tenue">
                      {fechaHora(v.fecha)}
                      {v.usuario ? ` · ${v.usuario}` : ''}
                    </div>
                  </div>
                  <strong className="num">{plata(v.total)}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {carrito.items.length > 0 && (
        <div className="barra-total">
          <div className="barra-total__fila">
            <div style={{ flex: 1 }}>
              <div className="muy-tenue">
                {carrito.cantidadTotal} {carrito.cantidadTotal === 1 ? 'prenda' : 'prendas'}
              </div>
              <div className="num" style={{ fontSize: '1.4rem', fontWeight: 750 }}>
                {plata(carrito.total)}
              </div>
            </div>
            <button type="button" className="btn btn--acento btn--grande" onClick={() => setConfirmar(true)}>
              Confirmar venta
            </button>
          </div>
        </div>
      )}

      {confirmar && (
        <Hoja titulo="Confirmar venta" onCerrar={() => setConfirmar(false)} bloqueada={guardando}>
          <ul className="lista">
            {carrito.items.map((i) => (
              <li key={i.varianteId}>
                <span style={{ flex: 1 }}>
                  {i.cantidad}× <span className="codigo">{i.codigo}</span> <span className="tenue">{i.detalle}</span>
                </span>
                <span className="num">{plata(i.precio * i.cantidad)}</span>
              </li>
            ))}
          </ul>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', margin: '12px 0 16px' }}>
            <span>Total</span>
            <span className="num" style={{ fontSize: '1.6rem', fontWeight: 750 }}>
              {plata(carrito.total)}
            </span>
          </div>
          <button type="button" className="btn btn--acento btn--ancho btn--grande" onClick={vender} disabled={guardando}>
            {guardando ? 'Registrando…' : 'Registrar venta y descontar stock'}
          </button>
        </Hoja>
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
      {escanear && (
        <Escaner
          onLeer={(t) => {
            setEscanear(false);
            buscarCodigo(codigoDesdeQr(t));
          }}
          onCerrar={() => setEscanear(false)}
        />
      )}
      {tostada}
    </>
  );
}
