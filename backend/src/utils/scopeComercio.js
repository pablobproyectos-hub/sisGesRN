/**
 * Separación de datos por comercio (multi-tenant). Cada consulta a una
 * tabla que tenga `comercioId` tiene que pasar por acá: si falta el
 * comercio, falla fuerte en vez de devolver datos de todos mezclados.
 *
 *   Modelo.findAll({ where: conComercio(comercioId, { activo: true }) })
 */
function conComercio(comercioId, whereExtra = {}) {
  if (!comercioId) {
    throw new Error('conComercio: comercioId es obligatorio');
  }
  return { ...whereExtra, comercioId };
}

module.exports = { conComercio };
