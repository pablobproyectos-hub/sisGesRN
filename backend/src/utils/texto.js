/** Minúsculas y sin acentos, para comparar textos al buscar. */
function sinAcentos(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

module.exports = { sinAcentos };
