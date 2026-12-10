import { Link } from 'react-router-dom';
import { plata } from '../../lib/formato';

/** Precio de la tienda: si está en oportunidad, muestra el anterior tachado y el descuento. */
export function Precio({ precio, antes }) {
  if (!antes) return <span className="z-precio num">{plata(precio)}</span>;
  return (
    <span className="z-precio num">
      <s aria-label={`Antes ${plata(antes)}`}>{plata(antes)}</s>
      <span className="z-precio__pct">-{Math.round((1 - precio / antes) * 100)}%</span>
      <span>{plata(precio)}</span>
    </span>
  );
}

/** Tarjeta de producto: la foto manda; el texto, chico y abajo. "Nuevo" arriba a la derecha. */
export default function Tarjeta({ m, i = 0 }) {
  return (
    <Link className="z-prod" to={`/p/${m.codigo}`} style={{ '--i': Math.min(i, 11) }}>
      <div className="z-prod__foto">
        {m.foto ? <img src={m.foto} alt="" loading="lazy" /> : <span className="z-prod__sinfoto">Sin foto</span>}
        {m.nuevo && <span className="z-prod__nuevo">Nuevo</span>}
      </div>
      <div className="z-prod__datos">
        <span className="z-prod__nombre">{m.nombre}</span>
        <Precio precio={m.precio} antes={m.precioAntes} />
      </div>
    </Link>
  );
}
