import { CONTACTO } from '../components/Logo';

/**
 * Formas de recibir el pedido. Hoy solo existe el retiro en el local; cuando se sume otra
 * (envío a domicilio, punto de retiro…) alcanza con agregarla a esta lista: la pantalla del
 * pedido pasa sola de "opción fija" a "elegí cómo recibirlo".
 * Para que el local sepa cuál eligió el cliente, el backend tiene que guardar `entrega` en el pedido.
 */
export const ENTREGAS = [
  {
    id: 'retiro',
    titulo: 'Retiro en el local',
    detalle: () => CONTACTO.direccion,
    texto: 'Apartamos tus prendas y el pago lo coordinamos con vos. Cuando esté disponible, vas a poder pagar acá mismo.',
  },
];
