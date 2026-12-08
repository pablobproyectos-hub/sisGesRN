import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { useSesion } from '../lib/sesion';
import { Aviso } from '../components/Comunes';
import Logo, { PieMarca } from '../components/Logo';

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
  const [verClave, setVerClave] = useState(false);

  useEffect(() => {
    api(`/c/${slug}`)
      .then(setComercio)
      .catch(() => setNoExiste(true));
  }, [slug]);

  if (sesion && sesion.comercio.slug === slug) {
    return <Navigate to={location.state?.desde || `/panel`} replace />;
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
      <form className="login__caja tarjeta" onSubmit={enviar}>
        <Logo completo invertido className="login__marca" style={{ width: 150, margin: '0 auto 18px' }} />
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
              <div className="campo-clave">
                <input className="input" type={verClave ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" className="campo-clave__ver" onClick={() => setVerClave(!verClave)} aria-label={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                  {verClave ? 'Ocultar' : 'Ver'}
                </button>
              </div>
            </label>
            <Aviso>{error}</Aviso>
            <button className="btn btn--primario btn--ancho btn--grande" disabled={enviando}>
              {enviando ? 'Ingresando…' : 'Ingresar'}
            </button>
            {comercio?.tienda && (
              <p className="muy-tenue" style={{ textAlign: 'center', margin: '16px 0 0' }}>
                ¿Sos cliente? <Link to={`/`}>Mirá el catálogo</Link>
              </p>
            )}
          </>
        )}
      </form>
    </main>
  );
}
