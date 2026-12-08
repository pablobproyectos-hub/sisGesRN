import { createContext, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Carrito de la TIENDA online (el del panel de ventas es lib/carrito.jsx, aparte).
 * Un renglón: { codigo (de la variante), modelo (código del producto), nombre, talle, color,
 * precio, foto, cantidad }. Los precios acá son solo para mostrar: el servidor los recalcula
 * al confirmar el pedido. Se guarda en el navegador (un solo local a la vez).
 */
const Ctx = createContext(null);
const CLAVE = 'rn_bolsa';

function leer() {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE));
    return v && Array.isArray(v.items) ? v : { slug: null, items: [] };
  } catch {
    return { slug: null, items: [] };
  }
}

export function ProveedorBolsa({ children }) {
  const [estado, setEstado] = useState(leer);
  useEffect(() => {
    try { localStorage.setItem(CLAVE, JSON.stringify(estado)); } catch { /* sin almacenamiento */ }
  }, [estado]);
  const valor = useMemo(() => {
    const { items } = estado;
    return {
      slug: estado.slug,
      items,
      cantidad: items.reduce((s, i) => s + i.cantidad, 0),
      total: items.reduce((s, i) => s + i.cantidad * i.precio, 0),
      agregar(slug, item, cantidad = 1) {
        setEstado((e) => {
          const base = e.slug === slug ? e.items : [];
          const existe = base.find((i) => i.codigo === item.codigo);
          const items = existe ? base.map((i) => (i.codigo === item.codigo ? { ...i, ...item, cantidad: Math.min(i.cantidad + cantidad, 20) } : i)) : [...base, { ...item, cantidad }];
          return { slug, items };
        });
      },
      cambiar(codigo, cantidad) {
        setEstado((e) => ({ ...e, items: cantidad <= 0 ? e.items.filter((i) => i.codigo !== codigo) : e.items.map((i) => (i.codigo === codigo ? { ...i, cantidad: Math.min(cantidad, 20) } : i)) }));
      },
      quitar(codigo) {
        setEstado((e) => ({ ...e, items: e.items.filter((i) => i.codigo !== codigo) }));
      },
      vaciar: () => setEstado((e) => ({ ...e, items: [] })),
    };
  }, [estado]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useBolsa = () => useContext(Ctx);

/** Favoritos (corazón): solo en este navegador. */
const CLAVE_FAV = 'rn_favoritos';
export function useFavoritos() {
  const [lista, setLista] = useState(() => {
    try { return JSON.parse(localStorage.getItem(CLAVE_FAV)) || []; } catch { return []; }
  });
  const alternar = (codigo) =>
    setLista((l) => {
      const nueva = l.includes(codigo) ? l.filter((x) => x !== codigo) : [...l, codigo];
      try { localStorage.setItem(CLAVE_FAV, JSON.stringify(nueva)); } catch { /* ok */ }
      return nueva;
    });
  return [lista, alternar];
}
