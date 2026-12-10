import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/api';
import PanelLateral from './PanelLateral';

export const GENEROS = [['mujer', 'Mujer'], ['hombre', 'Hombre']];

/** "Remera" -> "Remeras", "Pantalón" -> "Pantalones". */
export const plural = (t) => (/s$/i.test(t) ? t : /ón$/i.test(t) ? `${t.slice(0, -2)}ones` : `${t}s`);

/** Menú de la tienda: primero Mujer u Hombre, y adentro Novedades, las categorías y Oportunidades. */
export default function MenuTienda({ slug, onCerrar }) {
  const [params] = useSearchParams();
  const [genero, setGenero] = useState(params.get('genero') || 'mujer');
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    api(`/c/${slug}/tienda`).then(setInfo).catch(() => setError(true));
  }, [slug]);

  const hay = info?.menu?.[genero];
  const tipos = info ? info.tipos.filter((t) => hay.tipos.includes(t.id)) : [];
  const c = info?.comercio;
  const ir = () => { window.scrollTo(0, 0); onCerrar(); };
  const enlace = (extra, texto, k) => (
    <li style={{ '--i': k }}>
      <Link to={`/?genero=${genero}${extra}`} onClick={ir}>{texto}</Link>
    </li>
  );
  let n = 0;
  const numero = () => `|${String(++n).padStart(2, '0')}|`;

  return (
    <PanelLateral titulo="Menú" onCerrar={onCerrar} className="z-menu">
      <Link to="/" className="z-menu__marca" onClick={ir}>Rosa Negra</Link>
      <div className="z-menu__cuerpo">
        <div className="z-menu__generos">
          {GENEROS.map(([valor, nombre]) => (
            <button type="button" key={valor} aria-pressed={genero === valor} onClick={() => setGenero(valor)}>{nombre}</button>
          ))}
        </div>
        {error && <p>No pudimos cargar el menú. Cerralo y probá de nuevo.</p>}
        {info && (
          <div className="z-menu__secciones" key={genero}>
            <section>
              <h3><span aria-hidden="true">{numero()}</span> Novedades</h3>
              <ul>{enlace('&seccion=novedades', 'Ver lo nuevo', 0)}</ul>
            </section>
            <section>
              <h3><span aria-hidden="true">{numero()}</span> Colección</h3>
              <ul>
                {enlace('', 'Ver todo', 1)}
                {tipos.map((t, k) => <FilaTipo key={t.id}>{enlace(`&tipos=${t.id}`, plural(t.nombre), k + 2)}</FilaTipo>)}
              </ul>
            </section>
            {hay.ofertas && (
              <section>
                <h3><span aria-hidden="true">{numero()}</span> Oportunidades</h3>
                <ul>{enlace('&seccion=oportunidades', 'Ver precios especiales', tipos.length + 2)}</ul>
              </section>
            )}
          </div>
        )}
      </div>
      {c && (
        <div className="z-menu__pie">
          {c.whatsapp && <a href={`https://wa.me/${String(c.whatsapp).replace(/\D/g, '')}`} target="_blank" rel="noreferrer">WhatsApp</a>}
          {c.instagram && <a href={`https://instagram.com/${c.instagram}`} target="_blank" rel="noreferrer">Instagram</a>}
          {c.direccion && <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.direccion)}`} target="_blank" rel="noreferrer">Cómo llegar</a>}
        </div>
      )}
    </PanelLateral>
  );
}

// Cada fila ya es un <li>: esto solo le da su clave a la lista.
const FilaTipo = ({ children }) => children;
