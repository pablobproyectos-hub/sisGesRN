import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ConfirmarModal from './ConfirmarModal';
import { IconoCaja } from './Iconos';

/**
 * Al entrar al panel, si quedaron pedidos sin terminar (por cobrar o por entregar), lo dice en el medio
 * de la pantalla. Solo se decide con la primera lectura: los que lleguen después quedan en el numerito.
 */
export default function CartelPedidos({ pedidos }) {
  const navegar = useNavigate();
  const { pathname } = useLocation();
  const decidido = useRef(false);
  const [abierto, setAbierto] = useState(false);
  const { listo, total, pendientes, porEntregar } = pedidos;
  useEffect(() => {
    if (!listo || decidido.current) return;
    decidido.current = true;
    if (total > 0 && pathname !== '/panel/pedidos') setAbierto(true);
  }, [listo, total, pathname]);
  if (!abierto) return null;
  const detalle = [
    pendientes > 0 && `${pendientes} ${pendientes === 1 ? 'espera el pago' : 'esperan el pago'}`,
    porEntregar > 0 && `${porEntregar} ${porEntregar === 1 ? 'está pagado y falta entregarlo' : 'están pagados y falta entregarlos'}`,
  ].filter(Boolean).join(' · ');
  return (
    <ConfirmarModal
      icono={<IconoCaja />}
      titulo={`Tenés ${total} ${total === 1 ? 'pedido' : 'pedidos'} para revisar`}
      texto={`${detalle}.`}
      confirmar="Ver pedidos"
      cancelar="Después"
      onCerrar={() => setAbierto(false)}
      onConfirmar={() => {
        setAbierto(false);
        navegar('/panel/pedidos');
      }}
    />
  );
}
