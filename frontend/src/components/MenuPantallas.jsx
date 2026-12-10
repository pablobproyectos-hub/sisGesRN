import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { useSesion } from '../lib/sesion';
import { IconoAjustes, IconoCaja, IconoCarrito, IconoCerrar, IconoClientes, IconoEtiqueta, IconoGrafico, IconoHistorial, IconoMas, IconoProveedor, IconoSalir } from './Iconos';

export function Opcion({ a, href, icono, texto, ayuda, extra, onIr }) {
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
    <Link className="menu-item" to={a} onClick={onIr}>
      {contenido}
    </Link>
  );
}

/** Menú con todas las pantallas: sale desde la izquierda (botón de arriba a la izquierda en el celular). */
export default function MenuPantallas({ onCerrar }) {
  const { slug } = useParams();
  const { sesion, salir, puede } = useSesion();
  const base = `/panel`;
  const [caja, setCaja] = useState(null);
  useEffect(() => {
    if (puede('vender')) api('/hoy').then((h) => setCaja(h.caja)).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const tecla = (e) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', tecla);
    return () => document.removeEventListener('keydown', tecla);
  }, [onCerrar]);

  // La pantalla de atrás no se mueve mientras el menú está abierto.
  useEffect(() => {
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = antes; };
  }, []);

  const grupos = [
    {
      titulo: 'Atajos',
      opciones: [
        puede('vender') && { a: `${base}/vender`, icono: <IconoCarrito />, texto: 'Vender', ayuda: 'Armar una venta y cobrar' },
        puede('editar_productos') && puede('ajustar_stock') && { a: `${base}/nuevo`, icono: <IconoMas />, texto: 'Cargar un producto', ayuda: 'Fotos, precio y cantidades' },
        { a: `${base}/etiquetas`, icono: <IconoEtiqueta />, texto: 'Etiquetas', ayuda: 'Imprimir etiquetas con QR' },
        puede('ver_estadisticas') && { a: `${base}/estadisticas`, icono: <IconoGrafico />, texto: 'Estadísticas', ayuda: 'Ventas, ganancia y cierres' },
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
        (puede('configurar_comercio') || puede('configurar_catalogo') || puede('gestionar_usuarios') || sesion.funcionalidades.tienda_online) && { a: `${base}/configuracion`, icono: <IconoAjustes />, texto: 'Configuración', ayuda: 'Datos del local, catálogo, usuarios y tienda online' },
      ],
    },
  ]
    .map((g) => ({ ...g, opciones: g.opciones.filter(Boolean) }))
    .filter((g) => g.opciones.length);

  const iniciales = sesion.comercio.nombre.split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

  return (
    <div className="menu-pantallas" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <aside className="menu-pantallas__panel" role="dialog" aria-modal="true" aria-label="Pantallas">
        <div className="menu-pantallas__cabeza">
          <span className="perfil__avatar" aria-hidden="true">{iniciales}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <strong className="una-linea" style={{ display: 'block' }}>{sesion.comercio.nombre}</strong>
            <div className="tenue una-linea">{sesion.usuario.nombre} · {sesion.usuario.rol}</div>
          </div>
          <button type="button" className="icono-btn" aria-label="Cerrar menú" onClick={onCerrar}><IconoCerrar /></button>
        </div>
        {grupos.map((g) => (
          <nav key={g.titulo} className="seccion" aria-label={g.titulo}>
            <h2 className="rotulo-seccion">{g.titulo}</h2>
            <div className="menu-grupo">
              {g.opciones.map((o) => <Opcion key={o.a || o.href} {...o} onIr={onCerrar} />)}
            </div>
          </nav>
        ))}
        <button type="button" className="btn btn--ancho btn--peligro seccion" onClick={salir}>
          <IconoSalir /> Cerrar sesión
        </button>
      </aside>
    </div>
  );
}
