import { N, R } from './logoDatos';

/**
 * Logo de Rosa Negra: círculo con "RN" cruzado por la franja.
 *  - compacto: solo el círculo con RN (espacios chicos).
 *  - completo: con la leyenda "ROSA NEGRA" en la franja.
 * `invertido` = negro sobre blanco (para fondos claros); por defecto blanco sobre fondo oscuro.
 * Las letras van como trazos (sin depender de que la fuente haya cargado).
 */
export default function Logo({ completo = false, invertido = false, className = '', titulo = 'Rosa Negra', ...resto }) {
  const circulo = invertido ? '#0a0a0a' : '#ffffff';
  const fondo = invertido ? '#ffffff' : '#0a0a0a';
  return (
    <svg viewBox="130 130 740 740" className={`logo ${className}`} role="img" aria-label={titulo} {...resto}>
      <circle cx="500" cy="500" r="370" fill={circulo} />
      <g fill={fondo} transform="translate(148 684) scale(0.52 -0.52)">
        <path d={R} />
        <path transform="translate(643 0)" d={N} />
      </g>
      <rect x="130" y="468" width="740" height="64" fill={fondo} />
      {completo && (
        <text x="500" y="500" textAnchor="middle" dominantBaseline="central" fontFamily="Montserrat Variable, Montserrat, sans-serif" fontSize="30" letterSpacing="20" fill={circulo}>
          ROSA   NEGRA
        </text>
      )}
    </svg>
  );
}

/** Datos de contacto del local, tal cual el logo. */
export const CONTACTO = {
  direccion: '25 de Mayo 172 - Almafuerte, Cba',
  instagram: 'rosanegra_._',
  whatsapp: '3571688602',
};

/** Pie con el logo y los datos de contacto (tienda y pantallas públicas). */
export function PieMarca() {
  return (
    <footer className="pie-marca">
      <Logo completo invertido className="logo--ancho" style={{ width: 150 }} />
      <div className="rotulo">
        <div>{CONTACTO.direccion}</div>
        <div><a href={`https://instagram.com/${CONTACTO.instagram}`} target="_blank" rel="noreferrer">@{CONTACTO.instagram}</a></div>
        <div><a href={`https://wa.me/54${CONTACTO.whatsapp}`} target="_blank" rel="noreferrer">WhatsApp {CONTACTO.whatsapp}</a></div>
      </div>
    </footer>
  );
}
