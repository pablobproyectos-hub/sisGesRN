/**
 * Permisos que puede tener un ROL. Cada usuario tiene un rol; un rol con
 * `esAdmin = true` tiene todos los permisos (es el caso de un negocio
 * familiar con un único usuario).
 *
 * Pensado para comercios con varios usuarios: por ejemplo un rol
 * "Vendedor" con solo ['vender', 'ver_productos'] y un tope de descuento
 * (rol.topeDescuento) que se aplicará cuando existan los descuentos.
 *
 * Para sumar un permiso: agregarlo acá y usar exigirPermiso('<clave>') en
 * la ruta (una clave desconocida hace fallar el arranque del servidor).
 */
const PERMISOS = [
  { clave: 'ver_productos', nombre: 'Ver productos, precios y stock' },
  { clave: 'editar_productos', nombre: 'Cargar y editar productos' },
  { clave: 'cambiar_precios', nombre: 'Cambiar precios' },
  { clave: 'ver_costos', nombre: 'Ver costos' },
  { clave: 'ajustar_stock', nombre: 'Cargar y ajustar stock' },
  { clave: 'vender', nombre: 'Registrar ventas' },
  { clave: 'configurar_catalogo', nombre: 'Configurar tipos, características, talles y colores' },
];

const CLAVES_PERMISOS = PERMISOS.map((p) => p.clave);

function esPermisoConocido(clave) {
  return CLAVES_PERMISOS.includes(clave);
}

/** Lista efectiva de permisos de un rol. */
function permisosDeRol(rol) {
  if (!rol) return [];
  if (rol.esAdmin) return [...CLAVES_PERMISOS];
  return (rol.permisos || []).filter(esPermisoConocido);
}

module.exports = { PERMISOS, CLAVES_PERMISOS, esPermisoConocido, permisosDeRol };
