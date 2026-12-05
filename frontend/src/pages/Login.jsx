import { useEffect, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useSesion } from '../lib/sesion';
import { Aviso } from '../components/Comunes';

export default function Login() {
  const { slug } = useParams();
  const location = useLocation();
  const { sesion, ingresar } = useSesion();
  const [comercio, setComercio] = useState(null);
  const [noExiste, setNoExiste] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    api(`/c/${slug}`)
      .then(setComercio)
      .catch(() => setNoExiste(true));
  }, [slug]);

  if (sesion && sesion.comercio.slug === slug) {
    return <Navigate to={location.state?.desde || `/c/${slug}`} replace />;
  }

  const enviar = async (e) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await ingresar(slug, email, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="login">
      <form className="login__caja" onSubmit={enviar}>
        <img src="/icono.svg" alt="" className="login__marca" />
        {noExiste ? (
          <Aviso>No encontramos ningún comercio en esta dirección. Revisá el link.</Aviso>
        ) : (
          <>
            <h1>{comercio ? comercio.nombre : ' '}</h1>
            <p className="tenue" style={{ marginTop: 4, marginBottom: 24 }}>
              Ingresá para ver productos, precios y stock.
            </p>
            <label className="campo">
              <span>Email</span>
              <input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="campo">
              <span>Contraseña</span>
              <input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </label>
            <Aviso>{error}</Aviso>
            <button className="btn btn--primario btn--ancho btn--grande" disabled={enviando}>
              {enviando ? 'Ingresando…' : 'Ingresar'}
            </button>
          </>
        )}
      </form>
    </main>
  );
}
