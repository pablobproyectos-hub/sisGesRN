/**
 * Códigos de variante. Formato: número de modelo con ceros a la izquierda
 * + "-" + código del valor 1 (ej. talle) + código del valor 2 (ej. color).
 *
 *   armarCodigo(147, 4, 'M', 'N')  -> '0147-MN'
 *   armarCodigo(152, 4, '42', 'N') -> '0152-42N'
 *   armarCodigo(9, 4, null, null)  -> '0009'
 *
 * Para buscar se usa una versión "normalizada" que tolera que se escriba
 * sin ceros, sin guion, con espacios o en minúscula:
 *
 *   normalizarCodigo('0147-mn') === normalizarCodigo('147 MN') === '147MN'
 */
function armarCodigo(numero, digitos, codigo1, codigo2) {
  const base = String(numero).padStart(digitos, '0');
  const sufijo = `${codigo1 || ''}${codigo2 || ''}`.toUpperCase();
  return sufijo ? `${base}-${sufijo}` : base;
}

function normalizarCodigo(texto) {
  const limpio = String(texto || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '');
  return limpio.replace(/^0+(?=\d)/, '');
}

/** Código corto de un valor de atributo: mayúsculas, letras y números, hasta 4. */
function limpiarCodigoValor(texto) {
  return String(texto || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .slice(0, 4);
}

module.exports = { armarCodigo, normalizarCodigo, limpiarCodigoValor };
