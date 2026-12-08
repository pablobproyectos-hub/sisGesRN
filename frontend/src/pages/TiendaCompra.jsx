import { ENTREGAS } from '../lib/entregas';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { useBolsa } from '../lib/bolsa';
import { Aviso, EstadoVacio } from '../components/Comunes';
import { IconoCarrito } from '../components/Iconos';
import Ticket, { TicketAmpliado } from '../components/Ticket';
import Logo, { CONTACTO } from '../components/Logo';
import ConfirmarModal from '../components/ConfirmarModal';
import { RosaSVG } from '../components/Rosa';
import { Encabezado, IconoWhatsapp, PieTienda, linkWhatsapp, useTienda } from './Tienda';

const sinMovimiento = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function Percha() {
  return (
    <svg viewBox="0 0 64 40" className="prenda__percha" aria-hidden="true" focusable="false">
      <path d="M32 3a4 4 0 1 1 4 4c-2 1-4 2.5-4 5" fill="none" stroke="#0a0a0a" strokeWidth="2" strokeLinecap="round" />
      <path d="M32 12 5 31c-1.6 1.2-.8 4 1.4 4h51.2c2.2 0 3-2.8 1.4-4L32 12Z" fill="none" stroke="#0a0a0a" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

/** Una prenda colgada del riel: clickeable (va a su ficha), con cantidad y quitar (se descuelga). */
function Prenda({ item, slug, indice, alQuitar, alCambiar }) {
  const [cae, setCae] = useState(false);
  const quitar = () => {
    if (sinMovimiento()) return alQuitar(item.codigo);
    setCae(true);
  };
  return (
    <li
      className={`prenda${cae ? ' prenda--cae' : ''}`}
      style={{ '--i': indice, '--ry': `${(indice % 2 ? -1 : 1) * (34 + ((indice * 7) % 11))}deg` }}
      onAnimationEnd={(e) => e.animationName === 'descolgar' && alQuitar(item.codigo)}
    >
      <div className="prenda__colgada">
        <div className="prenda__lado">
          <Percha />
          <Link to={`/t/${slug}/p/${item.modelo}`} className="prenda__foto" aria-label={`Ver ${item.nombre}`}>
            {item.foto ? <img src={item.foto} alt="" /> : <span className="rotulo">Sin foto</span>}
          </Link>
        </div>
      </div>
      <p className="prenda__nombre">{item.nombre}</p>
      <p className="prenda__detalle rotulo">{[item.talle && `Talle ${item.talle}`, item.color].filter(Boolean).join(' · ')}</p>
      <p className="prenda__precio num">{plata(item.precio * item.cantidad)}</p>
      <div className="prenda__controles">
        <button type="button" onClick={() => alCambiar(item.codigo, item.cantidad - 1)} aria-label={`Una menos de ${item.nombre}`}>−</button>
        <span className="num" aria-live="polite">{item.cantidad}</span>
        <button type="button" onClick={() => alCambiar(item.codigo, item.cantidad + 1)} aria-label={`Una más de ${item.nombre}`}>+</button>
      </div>
      <button type="button" className="prenda__quitar rotulo" onClick={quitar}>Quitar</button>
    </li>
  );
}

/** Carrito: las prendas cuelgan de un riel (que se desliza si hay muchas). */
export function Carrito() {
  const { slug } = useParams();
  const { info } = useTienda(slug);
  const bolsa = useBolsa();
  const items = bolsa.slug === slug ? bolsa.items : [];
  const total = items.reduce((s, i) => s + i.precio * i.cantidad, 0);
  return (
    <div className="tienda">
      <Encabezado comercio={info?.comercio} slug={slug} atras />
      <main className="contenido contenido--ancho" style={{ paddingTop: 14, paddingBottom: 40 }}>
        <h1 className="carrito__titulo">Tu <em>carrito</em></h1>
        {items.length === 0 ? (
          <EstadoVacio icono={<IconoCarrito />} titulo="Todavía no colgaste nada" accion={<Link className="btn btn--primario" to={`/t/${slug}`}>Ver prendas</Link>}>
            Cuando agregues una prenda, la vas a ver colgada acá.
          </EstadoVacio>
        ) : (
          <>
            <div className="perchero" role="region" aria-label="Prendas en tu carrito" tabIndex={0}>
              <ul className="perchero__fila">
                {items.map((i, n) => (
                  <Prenda key={i.codigo} item={i} slug={slug} indice={n} alQuitar={bolsa.quitar} alCambiar={bolsa.cambiar} />
                ))}
              </ul>
            </div>
            <div className="carrito__total">
              <div className="rotulo">Total</div>
              <div className="carrito__monto num">{plata(total)}</div>
              <p className="muy-tenue">{bolsa.cantidad} {bolsa.cantidad === 1 ? 'prenda' : 'prendas'} · retiro en el local</p>
            </div>
            <div className="botonera">
              <Link className="btn" to={`/t/${slug}`}>Seguir mirando</Link>
              <Link className="btn btn--primario" to={`/t/${slug}/pedido`}>Finalizar pedido</Link>
            </div>
          </>
        )}
        {info?.comercio && <PieTienda comercio={info.comercio} />}
      </main>
    </div>
  );
}

/** Datos del cliente y confirmación del pedido (el servidor recalcula precios y aparta el stock). */
export function Pedido() {
  const { slug } = useParams();
  const navegar = useNavigate();
  const { info } = useTienda(slug);
  const bolsa = useBolsa();
  const items = bolsa.slug === slug ? bolsa.items : [];
  const [cliente, setCliente] = useState({ nombre: '', telefono: '', email: '' });
  const [nota, setNota] = useState('');
  const [entrega, setEntrega] = useState(ENTREGAS[0].id);
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const total = items.reduce((s, i) => s + i.precio * i.cantidad, 0);

  const confirmar = async (e) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const p = await api(`/c/${slug}/tienda/pedidos`, { metodo: 'POST', datos: { cliente, nota, items: items.map((i) => ({ codigo: i.codigo, cantidad: i.cantidad })) } });
      bolsa.vaciar();
      navegar(`/t/${slug}/pedido/${p.token}`, { replace: true, state: { nuevo: true } });
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };
  const campo = (clave, etiqueta, props = {}) => (
    <label className="campo-t">
      <span>{etiqueta}</span>
      <input value={cliente[clave]} onChange={(e) => setCliente({ ...cliente, [clave]: e.target.value })} {...props} />
    </label>
  );
  return (
    <div className="tienda">
      <Encabezado comercio={info?.comercio} slug={slug} atras />
      <main className="contenido contenido--ancho" style={{ paddingTop: 14, paddingBottom: 40 }}>
        <h1 className="carrito__titulo">Finalizar <em>pedido</em></h1>
        {items.length === 0 ? (
          <EstadoVacio icono={<IconoCarrito />} titulo="Tu carrito está vacío" accion={<Link className="btn btn--primario" to={`/t/${slug}`}>Ver prendas</Link>}>Agregá algo para armar tu pedido.</EstadoVacio>
        ) : (
          <form className="pedido" onSubmit={confirmar}>
            <div className="pedido__datos">
              <section className="pedido__bloque">
                <h2>Tus datos</h2>
                <p className="muy-tenue">Los usamos solo para avisarte de tu pedido.</p>
                {campo('nombre', 'Nombre y apellido', { required: true, maxLength: 100, autoComplete: 'name', placeholder: 'Como figura en tu documento' })}
                {campo('telefono', 'Teléfono', { required: true, inputMode: 'tel', maxLength: 40, autoComplete: 'tel', placeholder: 'Ej. 3571 123456' })}
                {campo('email', 'Email (opcional)', { type: 'email', maxLength: 120, autoComplete: 'email', placeholder: 'para enviarte el comprobante' })}
                <label className="campo-t">
                  <span>Algo que quieras avisarnos (opcional)</span>
                  <textarea rows={2} maxLength={300} value={nota} onChange={(e) => setNota(e.target.value)} />
                </label>
              </section>
              {ENTREGAS.length === 1 ? (
                <section className="pedido__bloque pedido__retiro">
                  <span className="pedido__retiro-icono" aria-hidden="true"><RosaSVG /></span>
                  <div>
                    <h2>{ENTREGAS[0].titulo}</h2>
                    <p>{ENTREGAS[0].detalle()}</p>
                    <p className="muy-tenue">{ENTREGAS[0].texto}</p>
                  </div>
                </section>
              ) : (
                <section className="pedido__bloque">
                  <h2>¿Cómo lo recibís?</h2>
                  <div className="entregas" role="radiogroup" aria-label="Forma de entrega">
                    {ENTREGAS.map((e) => (
                      <button key={e.id} type="button" role="radio" aria-checked={entrega === e.id} className={`entrega${entrega === e.id ? ' entrega--activa' : ''}`} onClick={() => setEntrega(e.id)}>
                        <strong>{e.titulo}</strong>
                        <span>{e.detalle()}</span>
                        <small>{e.texto}</small>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
            <aside className="pedido__resumen">
              <h2>Tu pedido</h2>
              <ul className="pedido__lista">
                {items.map((i) => (
                  <li key={i.codigo}>
                    <span className="pedido__mini">{i.foto ? <img src={i.foto} alt="" /> : null}<span className="pedido__cant num">{i.cantidad}</span></span>
                    <span className="pedido__item">
                      <strong>{i.nombre}</strong>
                      <span className="muy-tenue">{[i.talle && `Talle ${i.talle}`, i.color].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="num">{plata(i.precio * i.cantidad)}</span>
                  </li>
                ))}
              </ul>
              <div className="pedido__total"><span>Total</span><strong className="num">{plata(total)}</strong></div>
              <Aviso>{error}</Aviso>
              <button className="btn btn--primario btn--ancho btn--grande pedido__confirmar" disabled={enviando}>{enviando ? 'Confirmando…' : 'Confirmar pedido'}</button>
              <Link className="pedido__volver" to={`/t/${slug}/carrito`}>Volver al carrito</Link>
            </aside>
          </form>
        )}
      </main>
    </div>
  );
}

const SEGUNDOS_AL_INICIO = 15;

/** Pantalla del ticket: se "imprime" saliendo de la impresora y se amplía al tocarlo. */
export function PedidoTicket() {
  const { slug, token } = useParams();
  const { info } = useTienda(slug);
  const [p, setP] = useState(null);
  const [error, setError] = useState(null);
  const [grande, setGrande] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [pregunta, setPregunta] = useState(false);
  useEffect(() => {
    api(`/c/${slug}/tienda/pedidos/${encodeURIComponent(token)}`).then(setP).catch((e) => setError(e.status === 404 ? 'No encontramos ese pedido.' : e.message));
  }, [slug, token]);
  const cancelar = async () => {
    setCancelando(true);
    try { setP(await api(`/c/${slug}/tienda/pedidos/${encodeURIComponent(token)}/cancelar`, { metodo: 'POST' })); } catch (e) { setError(e.message); } finally { setCancelando(false); setPregunta(false); }
  };
  const pagoUrl = p?.pagoUrl;
  const c = info?.comercio;

  // Recién terminada la compra: avisa y, a los pocos segundos, te lleva al inicio de la tienda.
  const { state } = useLocation();
  const navegar = useNavigate();
  const [segundos, setSegundos] = useState(state?.nuevo ? SEGUNDOS_AL_INICIO : null);
  const esperaPago = Boolean(pagoUrl) && p?.estado === 'pendiente';
  useEffect(() => {
    if (segundos === null || !p || esperaPago || grande || pregunta) return undefined;
    if (segundos <= 0) {
      navegar(`/t/${slug}`, { replace: true });
      return undefined;
    }
    const t = setTimeout(() => setSegundos((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [segundos, p, esperaPago, grande, pregunta, slug, navegar]);

  return (
    <div className="tienda">
      <Encabezado comercio={c} slug={slug} atras />
      <main className="contenido" style={{ paddingTop: 14, paddingBottom: 40 }}>
        <Aviso>{error}</Aviso>
        {!p && !error && <div className="cargando">Cargando…</div>}
        {p && (
          <>
            <div className="impresora" aria-hidden="true">
              <span className="impresora__led" />
              <Logo className="impresora__logo" />
              <span className="impresora__ranura" />
            </div>
            <div className="ticket-salida">
              <div className="ticket-salida__papel" onClick={() => setGrande(true)} role="button" tabIndex={0} aria-label="Ampliar el ticket" onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setGrande(true))}>
                <Ticket pedido={p} slug={slug} alIr={(e) => e.stopPropagation()} />
              </div>
            </div>
            <p className="muy-tenue ticket-ayuda">Tocá el ticket para verlo en grande.</p>
            {segundos !== null && !esperaPago && (
              <div className="redireccion" role="status">
                <span>¡Gracias por tu compra! En <strong className="num">{Math.max(segundos, 0)}</strong> {segundos === 1 ? 'segundo' : 'segundos'} te llevamos al inicio de la tienda.</span>
                <button type="button" className="btn" onClick={() => setSegundos(null)}>Quedarme acá</button>
              </div>
            )}
            <div className="botonera ticket-botones">
              {pagoUrl && p.estado === 'pendiente' && <a className="btn btn--primario" href={pagoUrl}>Pagar ahora</a>}
              <button type="button" className="btn" onClick={() => window.print()}>Imprimir / guardar PDF</button>
              {c?.whatsapp && (
                <a className="btn" href={linkWhatsapp(c.whatsapp, `¡Hola! Hice el pedido N° ${p.numero}. ${window.location.href}`)} target="_blank" rel="noreferrer"><IconoWhatsapp /> Avisar al local</a>
              )}
              
              <Link className="btn" to={`/t/${slug}`}>Volver a la tienda</Link>
              {p.estado === 'pendiente' && <button type="button" className="btn btn--peligro" onClick={() => setPregunta(true)}>Cancelar pedido</button>}
            </div>
          </>
        )}
        {c && <PieTienda comercio={c} />}
      </main>
      {pregunta && (
        <ConfirmarModal
          icono={<RosaSVG />}
          titulo="¿Cancelás tu pedido?"
          texto="Las prendas que apartamos vuelven a estar disponibles para otras personas. Si cambiás de idea, vas a tener que armar el pedido de nuevo."
          confirmar="Sí, cancelar pedido"
          cancelar="No, mantenerlo"
          cargando={cancelando}
          onConfirmar={cancelar}
          onCerrar={() => setPregunta(false)}
        />
      )}
      {grande && p && <TicketAmpliado pedido={p} slug={slug} onCerrar={() => setGrande(false)} />}
    </div>
  );
}
