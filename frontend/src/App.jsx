import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useSesion } from './lib/sesion';
import { almacen, api } from './lib/api';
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
import Admin from './pages/Admin';
import { Tienda } from './pages/Tienda';
import ProductoTienda from './pages/ProductoTienda';
import { Carrito, Pedido, PedidoTicket } from './pages/TiendaCompra';
import Pedidos from './pages/Pedidos';
import { RosasVoladoras } from './components/Rosa';
import { FiltroRasgon, Intro, TransicionRuta } from './components/Entradas';

// Trae la librería de gráficos: se descarga recién al abrir la pantalla.
const Estadisticas = lazy(() => import('./pages/Estadisticas'));

/** Exige sesión del MISMO comercio que la URL; si no, al login de ese comercio. */
function ConSesion({ children }) {
  const { slug } = useParams();
  const location = useLocation();
  const { cargando, sesion, error } = useSesion();
  if (cargando) return <div className="cargando">Cargando…</div>;
  if (error) return <div className="contenido"><div className="aviso aviso--error">{error}</div></div>;
  if (!sesion || sesion.comercio.slug !== slug) {
    // QR de una etiqueta escaneado por alguien sin sesión (un cliente).
    const qr = /^\/c\/[^/]+\/p\/([^/]+)$/.exec(location.pathname);
    if (qr) return <QrSinSesion slug={slug} codigo={decodeURIComponent(qr[1])} />;
    return <Navigate to={`/c/${slug}/login`} replace state={{ desde: location.pathname + location.search }} />;
  }
  return children;
}

/** Si la tienda online está prendida, el cliente ve el producto ahí; si no, va al login. */
function QrSinSesion({ slug, codigo }) {
  const [destino, setDestino] = useState(null);
  useEffect(() => {
    api(`/c/${slug}`)
      .then((c) => setDestino(c.tienda ? `/t/${slug}/p/${encodeURIComponent(codigo)}` : `/c/${slug}/login`))
      .catch(() => setDestino(`/c/${slug}/login`));
  }, [slug, codigo]);
  if (!destino) return <div className="cargando">Cargando…</div>;
  return <Navigate to={destino} replace state={{ desde: `/c/${slug}/p/${codigo}` }} />;
}

function Inicio() {
  const slug = almacen.slug();
  if (slug) return <Navigate to={`/c/${slug}`} replace />;
  return (
    <main className="login">
      <div className="login__caja">
        <h1>Gestión del local</h1>
        <p className="tenue">Entrá con el link de tu comercio (por ejemplo /c/nombre-del-local).</p>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <>
    <FiltroRasgon />
    <Intro />
    <TransicionRuta />
    <RosasVoladoras />
    <Routes>
      <Route path="/" element={<Inicio />} />
      <Route path="/c/:slug/login" element={<Login />} />
      <Route path="/t/:slug" element={<Tienda />} />
      <Route path="/t/:slug/p/:codigo" element={<ProductoTienda />} />
      <Route path="/t/:slug/carrito" element={<Carrito />} />
      <Route path="/t/:slug/pedido" element={<Pedido />} />
      <Route path="/t/:slug/pedido/:token" element={<PedidoTicket />} />
      <Route path="/admin" element={<Admin />} />
      <Route
        path="/c/:slug"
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
      <Route path="*" element={<Inicio />} />
    </Routes>
    </>
  );
}
