/**
 * Permisos que puede tener un ROL. Cada usuario tiene un rol; un rol con
 * `esAdmin = true` tiene todos los permisos (es el caso de un negocio
 * familiar con un único usuario).
 *
 * Pensado para comercios con varios usuarios: por ejemplo un rol
 * "Vendedor" con solo ['vender', 'ver_productos'] y un tope de descuento
 * (rol.topeDescuento, en %) que limita los descuentos al vender.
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
  { clave: 'vender', nombre: 'Registrar ventas, cambios y devoluciones' },
  { clave: 'anular_ventas', nombre: 'Anular ventas' },
  { clave: 'manejar_caja', nombre: 'Abrir y cerrar caja, registrar entradas y salidas de dinero' },
  { clave: 'cuentas_corrientes', nombre: 'Ver cuentas corrientes de clientes, cobrar deudas y hacer ajustes' },
  { clave: 'registrar_compras', nombre: 'Registrar compras a proveedores' },
  { clave: 'ver_estadisticas', nombre: 'Ver estadísticas y cierres' },
  { clave: 'configurar_comercio', nombre: 'Datos del comercio, formas de pago y cuentas' },
  { clave: 'configurar_catalogo', nombre: 'Configurar tipos, características, talles y colores' },
  { clave: 'gestionar_usuarios', nombre: 'Crear usuarios, cambiar sus claves y definir qué puede hacer cada rol' },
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
