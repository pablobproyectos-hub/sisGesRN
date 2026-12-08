import { useParams } from 'react-router-dom';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Opcion } from '../components/MenuPantallas';
import { IconoAjustes, IconoEstrella, IconoLlave, IconoUbicacion } from '../components/Iconos';

/** Configuración: todo lo de "Tu local" junto. */
export default function Ajustes() {
  const { slug } = useParams();
  const { sesion, puede } = useSesion();
  const base = `/c/${slug}`;
  const opciones = [
    puede('configurar_comercio') && { a: `${base}/comercio`, icono: <IconoUbicacion />, texto: 'Datos del local y formas de pago', ayuda: 'Cuentas para transferencias, WhatsApp, tienda online' },
    puede('configurar_catalogo') && { a: `${base}/config`, icono: <IconoAjustes />, texto: 'Tipos, características, talles y colores', ayuda: 'Cómo se ordenan tus productos' },
    puede('gestionar_usuarios') && { a: `${base}/usuarios`, icono: <IconoLlave />, texto: 'Usuarios y permisos', ayuda: 'Quién entra al sistema y qué puede hacer' },
    sesion.funcionalidades.tienda_online && { href: `/t/${slug}`, icono: <IconoEstrella />, texto: 'Ver la tienda online', ayuda: 'Lo que ven tus clientes' },
  ].filter(Boolean);
  return (
    <>
      <Barra titulo="Configuración" atras={base} />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <div className="menu-grupo">
          {opciones.map((o) => <Opcion key={o.a || o.href} {...o} />)}
        </div>
      </main>
    </>
  );
}
