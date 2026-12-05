import { Link, useParams } from 'react-router-dom';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { IconoAjustes, IconoSalir } from '../components/Iconos';

export default function Mas() {
  const { slug } = useParams();
  const { sesion, salir, puede } = useSesion();
  return (
    <>
      <Barra titulo="Más" />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <div className="tarjeta">
          <strong>{sesion.comercio.nombre}</strong>
          <div className="tenue">
            {sesion.usuario.nombre} · {sesion.usuario.rol}
          </div>
        </div>
        <div className="seccion" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {puede('configurar_catalogo') && (
            <Link className="btn btn--ancho" style={{ justifyContent: 'flex-start' }} to={`/c/${slug}/config`}>
              <IconoAjustes /> Tipos, características, talles y colores
            </Link>
          )}
          <button type="button" className="btn btn--ancho btn--peligro" style={{ justifyContent: 'flex-start' }} onClick={salir}>
            <IconoSalir /> Cerrar sesión en este celular
          </button>
        </div>
        <section className="seccion tarjeta">
          <h2>Tenerla como app</h2>
          <p className="tenue" style={{ marginBottom: 0 }}>
            En el celular, abrí el menú del navegador y elegí <strong>“Agregar a la pantalla de inicio”</strong> (o “Instalar app”). Queda con su ícono, como cualquier aplicación. Se puede usar en varios celulares a la vez.
          </p>
        </section>
      </main>
    </>
  );
}
