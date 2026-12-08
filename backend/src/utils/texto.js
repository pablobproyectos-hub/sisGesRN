/** Minúsculas y sin acentos, para comparar textos al buscar. */
function sinAcentos(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/**
 * Formas con las que una palabra buscada puede aparecer en un texto: ella
 * misma y su singular ("remeras" -> "remera", "pantalones" -> "pantalon",
 * "largas" -> "larga"). Así "remeras" encuentra "remera mangas cortas" y
 * "mangas largas" encuentra "manga larga". Al ser "contiene", escribir una
 * palabra a medias también sirve.
 */
function formasDePalabra(palabra) {
  const formas = new Set([palabra]);
  if (palabra.length > 3 && palabra.endsWith('s')) {
    formas.add(palabra.slice(0, -1));
    if (palabra.length > 4 && palabra.endsWith('es')) formas.add(palabra.slice(0, -2));
  }
  return [...formas];
}

/** ¿Están todas las palabras buscadas en el texto (ya sin acentos y en minúsculas)? */
function contienePalabras(textoNormalizado, palabras) {
  return palabras.every((p) => formasDePalabra(p).some((f) => textoNormalizado.includes(f)));
}

module.exports = { sinAcentos, formasDePalabra, contienePalabras };
