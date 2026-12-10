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
  const [usuario, setUsuario] = useState('');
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
      await ingresar(slug, usuario, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="login">
      <form className="login__caja" onSubmit={enviar}>
        <Logo className="login__marca" titulo="" aria-hidden="true" />
        {noExiste ? (
          <Aviso>No encontramos ningún comercio en esta dirección. Revisá el link.</Aviso>
        ) : (
          <>
            <h1>{comercio ? comercio.nombre : ' '}</h1>
            <label className="login__campo">
              <span>Usuario</span>
              <input type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} value={usuario} onChange={(e) => setUsuario(e.target.value)} required />
            </label>
            <label className="login__campo">
              <span>Contraseña</span>
              <input type={verClave ? 'text' : 'password'} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              <button type="button" className="login__ver" onClick={() => setVerClave(!verClave)} aria-label={verClave ? 'Ocultar contraseña' : 'Mostrar contraseña'}>
                {verClave ? 'Ocultar' : 'Ver'}
              </button>
            </label>
            <Aviso>{error}</Aviso>
            <button className="login__entrar" disabled={enviando}>
              {enviando ? 'Ingresando…' : 'Ingresar'}
            </button>
            {comercio?.tienda && (
              <Link className="login__catalogo" to="/">
                Ver el catálogo
              </Link>
            )}
          </>
        )}
      </form>
    </main>
  );
}
