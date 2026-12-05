import { createContext, useContext, useEffect, useMemo, useState } from 'react';

/** Carrito de la venta en curso. Sobrevive a cambiar de pantalla (y a recargar). */
const Ctx = createContext(null);
const CLAVE = 'sisges_carrito';

function leer() {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE)) || [];
  } catch {
    return [];
  }
}

export function ProveedorCarrito({ children }) {
  const [items, setItems] = useState(leer);
  useEffect(() => {
    try {
      sessionStorage.setItem(CLAVE, JSON.stringify(items));
    } catch {
      /* sin almacenamiento */
    }
  }, [items]);

  const valor = useMemo(
    () => ({
      items,
      cantidadTotal: items.reduce((s, i) => s + i.cantidad, 0),
      total: items.reduce((s, i) => s + i.cantidad * i.precio, 0),
      /** item: { varianteId, codigo, nombre, detalle, precio, stock, foto } */
      agregar(item, cantidad = 1) {
        setItems((lista) => {
          const existe = lista.find((i) => i.varianteId === item.varianteId);
          if (existe) return lista.map((i) => (i.varianteId === item.varianteId ? { ...i, ...item, cantidad: i.cantidad + cantidad } : i));
          return [...lista, { ...item, cantidad }];
        });
      },
      cambiar(varianteId, cantidad) {
        setItems((lista) => (cantidad <= 0 ? lista.filter((i) => i.varianteId !== varianteId) : lista.map((i) => (i.varianteId === varianteId ? { ...i, cantidad } : i))));
      },
      vaciar: () => setItems([]),
    }),
    [items]
  );
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useCarrito = () => useContext(Ctx);
