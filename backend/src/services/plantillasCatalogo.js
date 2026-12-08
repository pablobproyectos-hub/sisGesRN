/**
 * Tipos de producto listos para usar. Al elegir uno se crea el tipo con sus características y opciones
 * (si el comercio ya tiene una característica con ese nombre se reutiliza y solo se le suman las opciones que falten)
 * y los talles que suele traer (solo los que el comercio tenga cargados).
 */
const LETRAS = ['S', 'M', 'L', 'XL'];
const NUMEROS = ['38', '40', '42', '44'];

const PLANTILLAS = [
  { clave: 'remera', nombre: 'Remera', talles: LETRAS, caracteristicas: [
    { nombre: 'Cuello', opciones: ['Redondo', 'En V', 'Polo', 'Alto'] },
    { nombre: 'Manga', opciones: ['Corta', 'Larga', 'Sin manga'] },
    { nombre: 'Calce', opciones: ['Ajustado', 'Regular', 'Holgado'] },
    { nombre: 'Estampa', opciones: ['Lisa', 'Estampada', 'Rayada'] },
  ] },
  { clave: 'musculosa', nombre: 'Musculosa', talles: LETRAS, caracteristicas: [
    { nombre: 'Cuello', opciones: ['Redondo', 'En V', 'Halter'] },
    { nombre: 'Calce', opciones: ['Ajustado', 'Regular', 'Holgado'] },
    { nombre: 'Estampa', opciones: ['Lisa', 'Estampada', 'Rayada'] },
  ] },
  { clave: 'camisa', nombre: 'Camisa', talles: LETRAS, caracteristicas: [
    { nombre: 'Manga', opciones: ['Corta', 'Larga'] },
    { nombre: 'Calce', opciones: ['Ajustado', 'Regular', 'Holgado'] },
    { nombre: 'Estampa', opciones: ['Lisa', 'Estampada', 'Rayada', 'Cuadros'] },
    { nombre: 'Material', opciones: ['Algodón', 'Lino', 'Jean'] },
  ] },
  { clave: 'buzo', nombre: 'Buzo', talles: LETRAS, caracteristicas: [
    { nombre: 'Capucha', opciones: ['Con capucha', 'Sin capucha'] },
    { nombre: 'Calce', opciones: ['Ajustado', 'Regular', 'Holgado'] },
    { nombre: 'Estampa', opciones: ['Liso', 'Estampado'] },
  ] },
  { clave: 'campera', nombre: 'Campera', talles: LETRAS, caracteristicas: [
    { nombre: 'Cierre', opciones: ['Con cierre', 'Con botones'] },
    { nombre: 'Calce', opciones: ['Ajustado', 'Regular', 'Holgado'] },
    { nombre: 'Material', opciones: ['Algodón', 'Jean', 'Cuero ecológico', 'Abrigo'] },
  ] },
  { clave: 'pantalon', nombre: 'Pantalón', talles: NUMEROS, caracteristicas: [
    { nombre: 'Tiro', opciones: ['Alto', 'Medio', 'Bajo'] },
    { nombre: 'Calce', opciones: ['Ajustado', 'Regular', 'Holgado', 'Recto', 'Oxford'] },
    { nombre: 'Material', opciones: ['Jean', 'Gabardina', 'Algodón'] },
    { nombre: 'Detalles', multiple: true, opciones: ['Con bolsillos', 'Con botones', 'Con cierre'] },
  ] },
  { clave: 'short', nombre: 'Short', talles: NUMEROS, caracteristicas: [
    { nombre: 'Tiro', opciones: ['Alto', 'Medio', 'Bajo'] },
    { nombre: 'Material', opciones: ['Jean', 'Gabardina', 'Algodón'] },
    { nombre: 'Detalles', multiple: true, opciones: ['Con bolsillos', 'Con botones', 'Con cierre'] },
  ] },
  { clave: 'pollera', nombre: 'Pollera', talles: NUMEROS, caracteristicas: [
    { nombre: 'Largo', opciones: ['Mini', 'Midi', 'Larga'] },
    { nombre: 'Tiro', opciones: ['Alto', 'Medio'] },
    { nombre: 'Material', opciones: ['Jean', 'Gabardina', 'Algodón'] },
  ] },
  { clave: 'vestido', nombre: 'Vestido', talles: LETRAS, caracteristicas: [
    { nombre: 'Largo', opciones: ['Mini', 'Midi', 'Largo'] },
    { nombre: 'Manga', opciones: ['Corta', 'Larga', 'Sin manga'] },
    { nombre: 'Cuello', opciones: ['Redondo', 'En V', 'Escote'] },
    { nombre: 'Estampa', opciones: ['Liso', 'Estampado', 'Floreado'] },
  ] },
  { clave: 'medias', nombre: 'Medias', talles: [], caracteristicas: [
    { nombre: 'Largo', opciones: ['Soquete', 'Media caña', 'Larga'] },
    { nombre: 'Estampa', opciones: ['Lisa', 'Estampada', 'Rayada'] },
  ] },
  { clave: 'accesorio', nombre: 'Accesorio', talles: [], caracteristicas: [
    { nombre: 'Material', opciones: ['Cuero ecológico', 'Tela', 'Metal'] },
  ] },
];

module.exports = { PLANTILLAS };
