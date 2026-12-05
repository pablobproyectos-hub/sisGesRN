const AppError = require('./AppError');

/** Convierte a entero positivo o tira 400. */
function idEntero(valor, nombre = 'id') {
  const n = Number(valor);
  if (!Number.isInteger(n) || n <= 0) throw AppError.badRequest(`${nombre} inválido`);
  return n;
}

/** "1,2,3" o [1,2,3] -> [1,2,3] (ignora lo que no sea entero positivo). */
function listaIds(valor) {
  if (valor === undefined || valor === null || valor === '') return [];
  const partes = Array.isArray(valor) ? valor : String(valor).split(',');
  return partes.map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

module.exports = { idEntero, listaIds };
