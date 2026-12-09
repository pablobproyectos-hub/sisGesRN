const AppError = require('./AppError');

const redondear = (n) => Math.round(n * 100) / 100;

/** Limpia la lista de planes que llega de la configuración. */
function limpiarPlanes(lista) {
  if (!Array.isArray(lista) || lista.length > 100) throw AppError.badRequest('Revisá las tarjetas y cuotas');
  const vistos = new Set();
  return lista.map((p) => {
    const tarjeta = String(p.tarjeta || '').trim().slice(0, 40);
    const cuotas = Number(p.cuotas);
    const recargo = Number(p.recargo || 0);
    if (!tarjeta) throw AppError.badRequest('Poné el nombre de la tarjeta');
    if (!Number.isInteger(cuotas) || cuotas < 1 || cuotas > 60) throw AppError.badRequest('Las cuotas van de 1 a 60');
    if (!Number.isFinite(recargo) || recargo < 0 || recargo > 500) throw AppError.badRequest('El recargo tiene que estar entre 0 y 500%');
    const clave = `${tarjeta.toLowerCase()}|${cuotas}`;
    if (vistos.has(clave)) throw AppError.badRequest(`${tarjeta} en ${cuotas} cuotas está repetido`);
    vistos.add(clave);
    return { tarjeta, cuotas, recargo: redondear(recargo) };
  });
}

/**
 * Recargo de un pago con tarjeta. `base` es lo que se paga con ese medio, sin recargo.
 * El porcentaje sale SIEMPRE de la configuración, nunca de lo que mande la pantalla.
 */
function aplicarPlan(medio, base, { tarjeta, cuotas } = {}) {
  const planes = medio.planes || [];
  if (!planes.length || base <= 0) return { tarjeta: null, cuotas: null, recargo: 0 };
  const plan = planes.find((p) => p.tarjeta === tarjeta && p.cuotas === Number(cuotas));
  if (!plan) throw AppError.badRequest(`Elegí la tarjeta y las cuotas de ${medio.nombre}`, 'FALTA_PLAN');
  return { tarjeta: plan.tarjeta, cuotas: plan.cuotas, recargo: redondear((base * plan.recargo) / 100) };
}

module.exports = { limpiarPlanes, aplicarPlan };
