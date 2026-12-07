import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api';
import { plata } from '../lib/formato';

/**
 * Tarjeta "cómo va el día" del inicio: lo vendido hoy (contra ayer a esta hora)
 * y si la caja está abierta. Cada parte aparece solo si el usuario puede verla.
 */
export default function ResumenHoy({ slug }) {
  const [hoy, setHoy] = useState(null);
  useEffect(() => {
    api('/hoy').then(setHoy).catch(() => {});
  }, []);
  if (!hoy || (!hoy.ventas && !hoy.caja)) return null;
  const { ventas, caja } = hoy;
  const hora = (iso) => new Date(iso).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });

  let comparacion = null;
  if (ventas && ventas.ayerAEstaHora > 0) {
    const pct = Math.round(((ventas.total - ventas.ayerAEstaHora) / ventas.ayerAEstaHora) * 100);
    comparacion = pct === 0 ? 'igual que ayer' : `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct)} % que ayer a esta hora`;
  }

  return (
    <div className="hoy">
      {ventas && (
        <Link to={`/c/${slug}/estadisticas`} className="hoy__parte hoy__parte--ventas">
          <span className="hoy__rotulo">Vendido hoy</span>
          <strong className="hoy__valor num">{plata(ventas.total)}</strong>
          <span className="hoy__detalle">
            {ventas.ventas} {ventas.ventas === 1 ? 'venta' : 'ventas'}
            {comparacion && <span className={ventas.total >= ventas.ayerAEstaHora ? 'texto-ok' : 'texto-error'}> · {comparacion}</span>}
          </span>
        </Link>
      )}
      {caja && (
        <Link to={`/c/${slug}/caja`} className="hoy__parte hoy__parte--caja">
          <span className="hoy__rotulo">Caja</span>
          <span className={`badge ${caja.abierta ? 'badge--ok' : ''}`}>
            {caja.abierta && <span className="hoy__punto" aria-hidden="true" />}
            {caja.abierta ? 'Abierta' : 'Sin movimientos'}
          </span>
          <span className="hoy__detalle">{caja.abierta ? `desde las ${hora(caja.abiertaEn)}` : 'Se abre sola al vender'}</span>
        </Link>
      )}
    </div>
  );
}
