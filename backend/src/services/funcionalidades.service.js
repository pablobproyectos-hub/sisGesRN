const { ComercioFuncionalidad } = require('../models');
const { FUNCIONALIDADES, habilitadaPorDefecto } = require('../config/funcionalidades');
const { conComercio } = require('../utils/scopeComercio');

/** { clave: true/false } de todas las funcionalidades para un comercio. */
async function mapaHabilitadas(comercioId) {
  const filas = await ComercioFuncionalidad.findAll({ where: conComercio(comercioId) });
  const mapa = {};
  for (const f of FUNCIONALIDADES) mapa[f.clave] = habilitadaPorDefecto(f.clave);
  for (const fila of filas) if (fila.clave in mapa) mapa[fila.clave] = fila.habilitada;
  return mapa;
}

async function estaHabilitada(comercioId, clave) {
  const mapa = await mapaHabilitadas(comercioId);
  return Boolean(mapa[clave]);
}

/** Activa o desactiva un módulo para un comercio (lo usará el panel /admin). */
async function cambiar(comercioId, clave, habilitada) {
  const [fila] = await ComercioFuncionalidad.findOrCreate({
    where: conComercio(comercioId, { clave }),
    defaults: { habilitada },
  });
  if (fila.habilitada !== habilitada) await fila.update({ habilitada });
}

module.exports = { mapaHabilitadas, estaHabilitada, cambiar };
