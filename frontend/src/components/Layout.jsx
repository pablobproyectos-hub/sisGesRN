import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useSesion } from '../lib/sesion';
import Logo from './Logo';
import { useCarrito } from '../lib/carrito';
import { usePedidosPorAtender } from '../lib/pedidosNuevos';
import { IconoAtras, IconoCaja, IconoCarrito, IconoClientes, IconoEtiqueta, IconoGrafico, IconoMas, IconoMenu, IconoPercha, IconoProveedor, IconoTipos } from './Iconos';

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
  const { sesion, puede } = useSesion();
  const base = `/c/${slug}`;
  const pedidos = usePedidosPorAtender();
  // Celular: solo lo esencial (Productos, Pedidos, Clientes y Más). Computadora: menú lateral completo.
  const items = [
    { a: base, texto: 'Productos', icono: <IconoPercha />, exacto: true },
    { a: `${base}/vender`, texto: 'Vender', icono: <IconoCarrito />, globo: cantidadTotal, escritorio: true },
    { a: `${base}/nuevo`, texto: 'Cargar', icono: <IconoMas />, escritorio: true },
    { a: `${base}/etiquetas`, texto: 'Etiquetas', icono: <IconoEtiqueta />, escritorio: true },
    ...(pedidos.activo ? [{ a: `${base}/pedidos`, texto: 'Pedidos', icono: <IconoCaja />, globo: pedidos.total }] : []),
    ...(puede('cuentas_corrientes') ? [{ a: `${base}/clientes`, texto: 'Clientes', icono: <IconoClientes /> }] : []),
    ...(puede('ver_estadisticas') ? [{ a: `${base}/estadisticas`, texto: 'Estadísticas', icono: <IconoGrafico />, escritorio: true }] : []),
    ...(puede('ver_productos') ? [{ a: `${base}/productos-stock`, texto: 'Productos y stock', icono: <IconoPercha />, escritorio: true }] : []),
    ...(puede('registrar_compras') ? [{ a: `${base}/proveedores`, texto: 'Proveedores', icono: <IconoProveedor />, escritorio: true }] : []),
    ...(puede('configurar_catalogo') ? [{ a: `${base}/config`, texto: 'Tipos y características', icono: <IconoTipos />, escritorio: true }] : []),
    { a: `${base}/mas`, texto: 'Más', icono: <IconoMenu /> },
  ];
  const columnasCelular = items.filter((i) => !i.escritorio).length;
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
        <div className="nav__fila" style={{ '--columnas': columnasCelular }}>
          {items.map((i) => (
            <NavLink key={i.a} to={i.a} end={i.exacto} className={({ isActive }) => [isActive ? 'activo' : '', i.escritorio ? 'nav__escritorio' : ''].filter(Boolean).join(' ') || undefined}>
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
