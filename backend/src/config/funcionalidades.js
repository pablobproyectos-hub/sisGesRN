/**
 * Lista CENTRAL de funcionalidades (módulos) que se activan o desactivan
 * por comercio. Es la única fuente de verdad: el middleware
 * exigirFuncionalidad() valida contra ella y el frontend la recibe en
 * /api/sesion.
 *
 * La tabla comercio_funcionalidades guarda solo EXCEPCIONES: sin fila, el
 * comercio toma `habilitadaPorDefecto` (true salvo que diga false). Así,
 * sumar una funcionalidad nueva no requiere migración.
 *
 * La ADMINISTRACIÓN (productos, stock, ventas en el local) es el núcleo y
 * no está acá: siempre está activa. La venta online es un módulo aparte.
 *
 * Las claves no se renombran una vez en uso.
 */
const FUNCIONALIDADES = [
  {
    clave: 'tienda_online',
    nombre: 'Venta online',
    descripcion: 'Tienda pública donde los clientes ven los productos con stock y compran.',
    modulo: 'extra',
    habilitadaPorDefecto: false,
  },
];

const CLAVES = FUNCIONALIDADES.map((f) => f.clave);

function esClaveConocida(clave) {
  return CLAVES.includes(clave);
}

function habilitadaPorDefecto(clave) {
  const f = FUNCIONALIDADES.find((x) => x.clave === clave);
  return !f || f.habilitadaPorDefecto !== false;
}

module.exports = { FUNCIONALIDADES, CLAVES, esClaveConocida, habilitadaPorDefecto };
