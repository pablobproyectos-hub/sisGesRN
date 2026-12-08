import { useParams as useParamsRouter } from 'react-router-dom';

/**
 * Este sistema es de UN solo comercio (Rosa Negra). La dirección ya no lleva el
 * slug: la tienda vive en la raíz (/) y el panel en /panel. El slug solo se
 * usa para hablar con la API (/api/c/<slug>/...).
 *
 * Para trabajar en local con otro comercio: frontend/.env.local con
 * VITE_COMERCIO_SLUG=local-demo
 */
export const SLUG = import.meta.env.VITE_COMERCIO_SLUG || 'rosa-negra';

/** Igual que useParams, pero siempre trae el slug del comercio. */
export function useParams() {
  return { ...useParamsRouter(), slug: SLUG };
}

/** ¿Esta ruta es de la tienda pública (todo lo que no es el panel)? */
export const esRutaTienda = (pathname) => !pathname.startsWith('/panel');
