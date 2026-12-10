import { useEffect, useState } from 'react';
import { api } from './api';
import { useSesion } from './sesion';

/**
 * Pedidos de la tienda que esperan al local (pendientes de pago + pagados por entregar).
 * Se consulta al entrar y cada 40 segundos mientras la pantalla está visible.
 */
export function usePedidosPorAtender() {
  const { sesion, puede } = useSesion();
  const activo = Boolean(sesion?.funcionalidades.tienda_online && puede('vender'));
  const [r, setR] = useState({ pendientes: 0, porEntregar: 0, listo: false });
  useEffect(() => {
    if (!activo) return undefined;
    let vivo = true;
    const leer = () => document.visibilityState === 'visible' && api('/pedidos/resumen').then((x) => vivo && setR({ ...x, listo: true })).catch(() => {});
    leer();
    // Al marcar un pedido como pagado, entregado o cancelado se actualiza el numerito al instante.
    window.addEventListener('rn-pedidos-cambiaron', leer);
    const t = setInterval(leer, 40000);
    document.addEventListener('visibilitychange', leer);
    return () => { vivo = false; clearInterval(t); document.removeEventListener('visibilitychange', leer); window.removeEventListener('rn-pedidos-cambiaron', leer); };
  }, [activo]);
  return { activo, ...r, total: r.pendientes + r.porEntregar };
}
