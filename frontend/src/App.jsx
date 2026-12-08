import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useParams as useParamsRouter } from 'react-router-dom';
import { useSesion } from './lib/sesion';
import { api } from './lib/api';
import { SLUG } from './lib/ruta';
import Layout from './components/Layout';
import Login from './pages/Login';
import Productos from './pages/Productos';
import Ficha from './pages/Ficha';
import ProductoForm from './pages/ProductoForm';
import Vender from './pages/Vender';
import Etiquetas from './pages/Etiquetas';
import Ajustes from './pages/Ajustes';
import PorCodigo from './pages/PorCodigo';
import Config from './pages/Config';
import Caja from './pages/Caja';
import Compras from './pages/Compras';
import Proveedores from './pages/Proveedores';
import ProductosStock from './pages/ProductosStock';
import Clientes, { FichaCliente } from './pages/Clientes';
import EstadoCuenta from './pages/EstadoCuenta';
import Comercio from './pages/Comercio';
import Usuarios from './pages/Usuarios';
import { Tienda } from './pages/Tienda';
import ProductoTienda from './pages/ProductoTienda';
import { Carrito, Pedido, PedidoTicket } from './pages/TiendaCompra';
import Pedidos from './pages/Pedidos';
import { RosasVoladoras } from './components/Rosa';
import { FiltroRasgon, Intro, TransicionRuta } from './components/Entradas';

// Trae la librería de gráficos: se descarga recién al abrir la pantalla.
const Estadisticas = lazy(() => import('./pages/Estadisticas'));

/** Exige sesión en el panel; si no hay, al login. */
function ConSesion({ children }) {
  const location = useLocation();
  const { cargando, sesion, error } = useSesion();
  if (cargando) return <div className="cargando">Cargando…</div>;
  if (error) return <div className="contenido"><div className="aviso aviso--error">{error}</div></div>;
  if (!sesion || sesion.comercio.slug !== SLUG) {
    // QR de una etiqueta escaneado por alguien sin sesión (un cliente).
    const qr = /^\/panel\/p\/([^/]+)$/.exec(location.pathname);
    if (qr) return <QrSinSesion codigo={decodeURIComponent(qr[1])} />;
    return <Navigate to="/panel/login" replace state={{ desde: location.pathname + location.search }} />;
  }
  return children;
}

/** Si la tienda online está prendida, el cliente ve el producto ahí; si no, va al login. */
function QrSinSesion({ codigo }) {
  const [destino, setDestino] = useState(null);
  useEffect(() => {
    api(`/c/${SLUG}`)
      .then((c) => setDestino(c.tienda ? `/p/${encodeURIComponent(codigo)}` : '/panel/login'))
      .catch(() => setDestino('/panel/login'));
  }, [codigo]);
  if (!destino) return <div className="cargando">Cargando…</div>;
  return <Navigate to={destino} replace state={{ desde: `/panel/p/${codigo}` }} />;
}

/** Links viejos (/c/<slug>/... y /t/<slug>/...): QR de etiquetas ya impresas, tickets, favoritos. */
function LinkViejo({ base }) {
  const resto = useParamsRouter()['*'];
  const { search } = useLocation();
  return <Navigate to={(base + (resto ? `/${resto}` : '') || '/') + search} replace />;
}

export default function App() {
  return (
    <>
    <FiltroRasgon />
    <Intro />
    <TransicionRuta />
    <RosasVoladoras />
    <Routes>
      {/* Tienda pública: la raíz del sitio */}
      <Route path="/" element={<Tienda />} />
      <Route path="/p/:codigo" element={<ProductoTienda />} />
      <Route path="/carrito" element={<Carrito />} />
      <Route path="/pedido" element={<Pedido />} />
      <Route path="/pedido/:token" element={<PedidoTicket />} />

      {/* Panel de gestión */}
      <Route path="/panel/login" element={<Login />} />
      <Route
        path="/panel"
        element={
          <ConSesion>
            <Layout />
          </ConSesion>
        }
      >
        <Route index element={<Productos />} />
        <Route path="m/:id" element={<Ficha />} />
        <Route path="m/:id/editar" element={<ProductoForm />} />
        <Route path="nuevo" element={<ProductoForm />} />
        <Route path="p/:codigo" element={<PorCodigo />} />
        <Route path="vender" element={<Vender />} />
        <Route path="pedidos" element={<Pedidos />} />
        <Route path="etiquetas" element={<Etiquetas />} />
        <Route path="mas" element={<Navigate to=".." replace />} />
        <Route path="config" element={<Config />} />
        <Route path="configuracion" element={<Ajustes />} />
        <Route path="caja" element={<Caja />} />
        <Route path="compras" element={<Compras />} />
        <Route path="proveedores" element={<Proveedores />} />
        <Route path="productos-stock" element={<ProductosStock />} />
        <Route path="clientes" element={<Clientes />} />
        <Route path="clientes/:id" element={<FichaCliente />} />
        <Route path="clientes/:id/estado" element={<EstadoCuenta />} />
        <Route path="estadisticas" element={<Suspense fallback={<div className="cargando">Cargando…</div>}><Estadisticas /></Suspense>} />
        <Route path="comercio" element={<Comercio />} />
        <Route path="usuarios" element={<Usuarios />} />
      </Route>

      <Route path="/c/:slug/*" element={<LinkViejo base="/panel" />} />
      <Route path="/t/:slug/*" element={<LinkViejo base="" />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
