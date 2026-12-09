import { plata } from '../lib/formato';
import { Chip } from './Comunes';

const redondear = (n) => Math.round(n * 100) / 100;

export const pidePlan = (medio) => Boolean(medio?.planes?.length);
export const planElegido = (medio, sel) => medio?.planes?.find((p) => p.tarjeta === sel?.tarjeta && p.cuotas === sel?.cuotas) || null;
/** Recargo en pesos. El que vale es el que calcula el servidor; esto es para mostrarlo antes. */
export const recargoDePlan = (medio, base, sel) => redondear((base * (planElegido(medio, sel)?.recargo || 0)) / 100);

const cuotasTexto = (n) => (n === 1 ? '1 pago' : `${n} cuotas`);
/** " · Visa 3 cuotas" para los pagos que se hicieron con tarjeta. */
export const textoPlan = (p) => (p.tarjeta ? ` · ${p.tarjeta} ${cuotasTexto(p.cuotas)}` : '');

/** Elegir tarjeta y cuotas de un medio que las tiene cargadas. `base` es lo que se paga con él, sin recargo. */
export default function PlanTarjeta({ medio, base, valor, onElegir }) {
  const tarjetas = [...new Set(medio.planes.map((p) => p.tarjeta))];
  const tarjeta = tarjetas.length === 1 ? tarjetas[0] : valor?.tarjeta;
  const cuotas = medio.planes.filter((p) => p.tarjeta === tarjeta).sort((a, b) => a.cuotas - b.cuotas);
  const plan = planElegido(medio, valor);
  const conRecargo = base + recargoDePlan(medio, base, valor);
  return (
    <div className="plan-tarjeta">
      {tarjetas.length > 1 && (
        <>
          <div className="etiqueta-campo">¿Qué tarjeta? ({medio.nombre})</div>
          <div className="chips">
            {tarjetas.map((t) => (
              <Chip key={t} activo={tarjeta === t} onClick={() => onElegir({ tarjeta: t, cuotas: null })}>
                {t}
              </Chip>
            ))}
          </div>
        </>
      )}
      {tarjeta && (
        <>
          <div className="etiqueta-campo">¿En cuántas cuotas?</div>
          <div className="chips">
            {cuotas.map((p) => (
              <Chip key={p.cuotas} activo={plan === p} onClick={() => onElegir({ tarjeta, cuotas: p.cuotas })}>
                {cuotasTexto(p.cuotas)}
                {p.recargo > 0 && ` +${p.recargo}%`}
              </Chip>
            ))}
          </div>
        </>
      )}
      {plan && (
        <div className="muy-tenue">
          Con la tarjeta paga {plata(conRecargo)}
          {plan.cuotas > 1 && ` (${plan.cuotas} de ${plata(redondear(conRecargo / plan.cuotas))})`}.
        </div>
      )}
    </div>
  );
}
