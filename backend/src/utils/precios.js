/** Reglas de precio y de "Novedades", en un solo lugar (tienda, pedidos y venta en el local). */
const DIAS_NOVEDAD = 30;

/** Precio de oferta válido (menor que el de lista) o null. */
function ofertaDe(m) {
  const oferta = Number(m.precioOferta);
  return m.precioOferta !== null && m.precioOferta !== undefined && oferta < Number(m.precio) ? oferta : null;
}

/** Lo que se cobra hoy. */
const precioVigente = (m) => ofertaDe(m) ?? Number(m.precio);

/** Una prenda es "Nueva" durante los primeros días desde que se cargó. */
const esNuevo = (creado) => Date.now() - new Date(creado).getTime() < DIAS_NOVEDAD * 86400000;

module.exports = { DIAS_NOVEDAD, ofertaDe, precioVigente, esNuevo };
