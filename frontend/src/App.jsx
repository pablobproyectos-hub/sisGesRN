import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { useSesion } from './lib/sesion';
import { almacen } from './lib/api';
import Layout from './components/Layout';
import Login from './pages/Login';
import Productos from './pages/Productos';
import Ficha from './pages/Ficha';
import ProductoForm from './pages/ProductoForm';
import Vender from './pages/Vender';
import Etiquetas from './pages/Etiquetas';
import PorCodigo from './pages/PorCodigo';
import Mas from './pages/Mas';
import Config from './pages/Config';

/** Exige sesión del MISMO comercio que la URL; si no, al login de ese comercio. */
function ConSesion({ children }) {
  const { slug } = useParams();
  const location = useLocation();
  const { cargando, sesion, error } = useSesion();
  if (cargando) return <div className="cargando">Cargando…</div>;
  if (error) return <div className="contenido"><div className="aviso aviso--error">{error}</div></div>;
  if (!sesion || sesion.comercio.slug !== slug) {
    return <Navigate to={`/c/${slug}/login`} replace state={{ desde: location.pathname + location.search }} />;
  }
  return children;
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
    <Routes>
      <Route path="/" element={<Inicio />} />
      <Route path="/c/:slug/login" element={<Login />} />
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
        <Route path="etiquetas" element={<Etiquetas />} />
        <Route path="mas" element={<Mas />} />
        <Route path="config" element={<Config />} />
      </Route>
      <Route path="*" element={<Inicio />} />
    </Routes>
  );
}
