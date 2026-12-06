import { createContext, useContext, useEffect, useMemo, useState } from 'react';

/**
 * Carrito de la venta en curso. Sobrevive a cambiar de pantalla (y a recargar).
 * Un renglón puede ser algo que se lleva o algo que el cliente DEVUELVE
 * (cambio o devolución): en ese caso resta del total.
 *   { clave, varianteId, codigo, nombre, detalle, precio, stock, foto, cantidad,
 *     devolucion?, ventaItemId?, ventaId?, max? }
 */
const Ctx = createContext(null);
const CLAVE = 'sisges_carrito';

const claveDe = (item) => (item.devolucion ? `d${item.ventaItemId || `v${item.varianteId}`}` : `v${item.varianteId}`);

function leer() {
  try {
    const lista = JSON.parse(sessionStorage.getItem(CLAVE)) || [];
    return lista.map((i) => ({ ...i, clave: i.clave || claveDe(i) }));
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

  const valor = useMemo(() => {
    const llevar = items.filter((i) => !i.devolucion);
    const devolver = items.filter((i) => i.devolucion);
    const subtotal = llevar.reduce((s, i) => s + i.cantidad * i.precio, 0);
    const devuelto = devolver.reduce((s, i) => s + i.cantidad * i.precio, 0);
    return {
      items,
      llevar,
      devolver,
      subtotal,
      devuelto,
      cantidadTotal: items.reduce((s, i) => s + i.cantidad, 0),
      unidadesLlevar: llevar.reduce((s, i) => s + i.cantidad, 0),
      total: subtotal - devuelto,
      /** Suma un producto que se lleva (o una devolución si item.devolucion). */
      agregar(item, cantidad = 1) {
        const clave = claveDe(item);
        setItems((lista) => {
          const existe = lista.find((i) => i.clave === clave);
          if (existe) {
            const nueva = Math.min(existe.cantidad + cantidad, item.max ?? Infinity);
            return lista.map((i) => (i.clave === clave ? { ...i, ...item, clave, cantidad: nueva } : i));
          }
          return [...lista, { ...item, clave, cantidad: Math.min(cantidad, item.max ?? Infinity) }];
        });
      },
      cambiar(clave, cantidad) {
        setItems((lista) => (cantidad <= 0 ? lista.filter((i) => i.clave !== clave) : lista.map((i) => (i.clave === clave ? { ...i, cantidad } : i))));
      },
      vaciar: () => setItems([]),
    };
  }, [items]);
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useCarrito = () => useContext(Ctx);
