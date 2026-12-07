import { NavLink, Outlet, useNavigate, useParams } from 'react-router-dom';
import { useSesion } from '../lib/sesion';
import { useCarrito } from '../lib/carrito';
import { IconoAtras, IconoCarrito, IconoEtiqueta, IconoMas, IconoMenu, IconoPercha } from './Iconos';

/** Barra superior: botón atrás opcional, título y acciones a la derecha. */
export function Barra({ titulo, atras, acciones }) {
  const navegar = useNavigate();
  const { sesion } = useSesion();
  return (
    <header className="barra">
      <div className="barra__fila">
        {atras && (
          <button type="button" className="icono-btn" aria-label="Volver" onClick={() => (window.history.length > 1 ? navegar(-1) : navegar(atras))}>
            <IconoAtras />
          </button>
        )}
        <div className="barra__titulo">
          {!atras && <span className="barra__comercio">{sesion?.comercio.nombre}</span>}
          {titulo}
        </div>
        {acciones}
      </div>
    </header>
  );
}

export default function Layout() {
  const { slug } = useParams();
  const { cantidadTotal } = useCarrito();
  const { sesion } = useSesion();
  const base = `/c/${slug}`;
  const items = [
    { a: base, texto: 'Productos', icono: <IconoPercha />, exacto: true },
    { a: `${base}/vender`, texto: 'Vender', icono: <IconoCarrito />, globo: cantidadTotal },
    { a: `${base}/nuevo`, texto: 'Cargar', icono: <IconoMas /> },
    { a: `${base}/etiquetas`, texto: 'Etiquetas', icono: <IconoEtiqueta /> },
    { a: `${base}/mas`, texto: 'Más', icono: <IconoMenu /> },
  ];
  return (
    <div className="app">
      <Outlet />
      <nav className="nav" aria-label="Principal">
        <div className="nav__marca" aria-hidden="true">
          <span className="nav__logo">{(sesion?.comercio.nombre || 'R').trim().charAt(0).toUpperCase()}</span>
          <span className="nav__nombre">{sesion?.comercio.nombre}</span>
        </div>
        <div className="nav__fila">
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
