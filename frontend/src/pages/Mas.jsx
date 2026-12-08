import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { IconoAjustes, IconoCaja, IconoCarrito, IconoClientes, IconoEstrella, IconoHistorial, IconoEtiqueta, IconoGrafico, IconoLlave, IconoMas, IconoPercha, IconoProveedor, IconoSalir, IconoUbicacion } from '../components/Iconos';

function Opcion({ a, href, icono, texto, ayuda, extra }) {
  const contenido = (
    <>
      <span className="menu-item__icono">{icono}</span>
      <span className="menu-item__texto">
        {texto}
        {ayuda && <span className="muy-tenue">{ayuda}</span>}
      </span>
      {extra}
      <span className="menu-item__flecha" aria-hidden="true">›</span>
    </>
  );
  return href ? (
    <a className="menu-item" href={href} target="_blank" rel="noreferrer">
      {contenido}
    </a>
  ) : (
    <Link className="menu-item" to={a}>
      {contenido}
    </Link>
  );
}

export default function Mas() {
  const { slug } = useParams();
  const { sesion, salir, puede } = useSesion();
  const base = `/c/${slug}`;
  const [caja, setCaja] = useState(null);
  useEffect(() => {
    if (puede('vender')) api('/hoy').then((h) => setCaja(h.caja)).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const grupos = [
    {
      titulo: 'Atajos',
      soloCelular: true,
      opciones: [
        puede('vender') && { a: `${base}/vender`, icono: <IconoCarrito />, texto: 'Vender', ayuda: 'Armar una venta y cobrar' },
        { a: `${base}/nuevo`, icono: <IconoMas />, texto: 'Cargar un producto', ayuda: 'Fotos, precio y cantidades' },
        { a: `${base}/etiquetas`, icono: <IconoEtiqueta />, texto: 'Etiquetas', ayuda: 'Imprimir etiquetas con QR' },
        puede('ver_estadisticas') && { a: `${base}/estadisticas`, icono: <IconoGrafico />, texto: 'Estadísticas', ayuda: 'Ventas, ganancia y cierres' },
        puede('ver_productos') && { a: `${base}/productos-stock`, icono: <IconoPercha />, texto: 'Productos y stock', ayuda: 'Lo más vendido y cuánto queda de cada cosa' },
      ],
    },
    {
      titulo: 'Plata y mercadería',
      opciones: [
        puede('vender') && {
          a: `${base}/caja`,
          icono: <IconoCarrito />,
          texto: 'Caja del día',
          ayuda: 'Se abre sola. Anotar gastos y cerrar el día',
          extra: caja && <span className={`badge ${caja.abierta ? 'badge--ok' : ''}`}>{caja.abierta ? 'Abierta' : 'Sin movimientos'}</span>,
        },
        puede('vender') && sesion.funcionalidades.tienda_online && { a: `${base}/pedidos`, icono: <IconoCarrito />, texto: 'Pedidos de la tienda online', ayuda: 'Marcar pagados y entregados' },
        puede('cuentas_corrientes') && { a: `${base}/clientes`, icono: <IconoClientes />, texto: 'Clientes y cuentas corrientes', ayuda: 'Quién debe, cuánto y desde cuándo' },
        puede('registrar_compras') && { a: `${base}/compras`, icono: <IconoCaja />, texto: 'Compras a proveedores', ayuda: 'Mercadería que entra, con su costo' },
        puede('registrar_compras') && { a: `${base}/proveedores`, icono: <IconoProveedor />, texto: 'Proveedores', ayuda: 'A quién le comprás, cuánto le debés y pagarle' },
        puede('ver_estadisticas') && { a: `${base}/estadisticas`, icono: <IconoHistorial />, texto: 'Estadísticas y cierres', ayuda: 'Qué se vende, cuánto se gana, qué reponer' },
      ],
    },
    {
      titulo: 'Tu local',
      opciones: [
        puede('configurar_comercio') && { a: `${base}/comercio`, icono: <IconoUbicacion />, texto: 'Datos del local y formas de pago', ayuda: 'Cuentas para transferencias, WhatsApp, tienda online' },
        puede('configurar_catalogo') && { a: `${base}/config`, icono: <IconoAjustes />, texto: 'Tipos, características, talles y colores', ayuda: 'Cómo se ordenan tus productos' },
        puede('gestionar_usuarios') && { a: `${base}/usuarios`, icono: <IconoLlave />, texto: 'Usuarios y permisos', ayuda: 'Quién entra al sistema y qué puede hacer' },
        sesion.funcionalidades.tienda_online && { href: `/t/${slug}`, icono: <IconoEstrella />, texto: 'Ver la tienda online', ayuda: 'Lo que ven tus clientes' },
      ],
    },
  ]
    .map((g) => ({ ...g, opciones: g.opciones.filter(Boolean) }))
    .filter((g) => g.opciones.length);

  const iniciales = sesion.comercio.nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  return (
    <>
      <Barra titulo="Más" />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <div className="perfil tarjeta">
          <span className="perfil__avatar" aria-hidden="true">
            {iniciales}
          </span>
          <div style={{ minWidth: 0 }}>
            <strong className="una-linea" style={{ display: 'block' }}>
              {sesion.comercio.nombre}
            </strong>
            <div className="tenue una-linea">
              {sesion.usuario.nombre} · {sesion.usuario.rol}
            </div>
          </div>
        </div>

        {grupos.map((g) => (
          <nav key={g.titulo} className={`seccion${g.soloCelular ? ' solo-celular' : ''}`} aria-label={g.titulo}>
            <h2 className="rotulo-seccion">{g.titulo}</h2>
            <div className="menu-grupo">
              {g.opciones.map((o) => (
                <Opcion key={o.a || o.href} {...o} />
              ))}
            </div>
          </nav>
        ))}

        <section className="seccion">
          <h2 className="rotulo-seccion">Tenerla como app</h2>
          <p className="tenue tarjeta" style={{ margin: 0 }}>
            En el celular, abrí el menú del navegador y elegí <strong>“Agregar a la pantalla de inicio”</strong> (o “Instalar app”). Queda con su ícono, como cualquier aplicación. Se puede usar en varios celulares a la vez.
          </p>
        </section>

        <button type="button" className="btn btn--ancho btn--peligro seccion" onClick={salir}>
          <IconoSalir /> Cerrar sesión en este celular
        </button>
      </main>
    </>
  );
}
