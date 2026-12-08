import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useSesion } from '../lib/sesion';
import Logo from './Logo';
import { useCarrito } from '../lib/carrito';
import { usePedidosPorAtender } from '../lib/pedidosNuevos';
import { IconoAtras, IconoCaja, IconoCarrito, IconoEtiqueta, IconoMas, IconoMenu, IconoPercha } from './Iconos';

/** Barra superior: botón atrás opcional, título y acciones a la derecha. */
export function Barra({ titulo, atras, acciones }) {
  const navegar = useNavigate();
  const { sesion } = useSesion();
  // La pestaña del navegador dice dónde estás (útil con varias abiertas).
  useEffect(() => {
    if (typeof titulo === 'string' && titulo) document.title = `${titulo} · ${sesion?.comercio.nombre || 'Gestión'}`;
  }, [titulo, sesion?.comercio.nombre]);
  return (
    <header className="barra">
      <div className="barra__fila">
        {atras && (
          <button type="button" className="icono-btn" aria-label="Volver" onClick={() => (window.history.length > 1 ? navegar(-1) : navegar(atras))}>
            <IconoAtras />
          </button>
        )}
        <Logo invertido className="marca-barra" />
        <div className="barra__titulo">
          {!atras && <span className="barra__comercio">{sesion?.comercio.nombre}</span>}
          {titulo}
        </div>
        {acciones}
      </div>
    </header>
  );
}

/** Aviso fijo cuando se corta internet: lo que se guarde ahora no llega al servidor. */
function AvisoSinConexion() {
  const [enLinea, setEnLinea] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setEnLinea(true);
    const off = () => setEnLinea(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  if (enLinea) return null;
  return (
    <div className="sin-conexion" role="status">
      Sin conexión. Revisá tu internet: lo que hagas ahora no se va a guardar.
    </div>
  );
}

export default function Layout() {
  const { slug } = useParams();
  const { pathname } = useLocation();
  // Al cambiar de pantalla se vuelve arriba (como en una app nativa).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  const { cantidadTotal } = useCarrito();
  const { sesion } = useSesion();
  const base = `/c/${slug}`;
  const pedidos = usePedidosPorAtender();
  const items = [
    { a: base, texto: 'Productos', icono: <IconoPercha />, exacto: true },
    { a: `${base}/vender`, texto: 'Vender', icono: <IconoCarrito />, globo: cantidadTotal },
    { a: `${base}/nuevo`, texto: 'Cargar', icono: <IconoMas /> },
    { a: `${base}/etiquetas`, texto: 'Etiquetas', icono: <IconoEtiqueta /> },
    ...(pedidos.activo ? [{ a: `${base}/pedidos`, texto: 'Pedidos', icono: <IconoCaja />, globo: pedidos.total }] : []),
    { a: `${base}/mas`, texto: 'Más', icono: <IconoMenu /> },
  ];
  return (
    <div className="app">
      <AvisoSinConexion />
      <div className="pantalla" key={pathname}>
        <Outlet />
      </div>
      <nav className="nav" aria-label="Principal">
        <div className="nav__marca" aria-hidden="true">
          <span className="nav__logo"><Logo invertido /></span>
          <span className="nav__nombre">{sesion?.comercio.nombre}</span>
        </div>
        <div className="nav__fila" style={{ gridTemplateColumns: `repeat(${items.length}, 1fr)` }}>
          {items.map((i) => (
            <NavLink key={i.a} to={i.a} end={i.exacto} className={({ isActive }) => (isActive ? 'activo' : undefined)}>
              {i.icono}
              {i.texto}
              {i.globo > 0 && <span className="nav__globo">{i.globo}</span>}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
