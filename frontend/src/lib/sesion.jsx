import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, almacen, onSesionVencida } from './api';

/**
 * Sesión del usuario: token (en el celular), datos del comercio, permisos
 * y la configuración del catálogo (tipos, características, talles, colores).
 */
const Ctx = createContext(null);

export function ProveedorSesion({ children }) {
  const [estado, setEstado] = useState({ cargando: Boolean(almacen.token()), sesion: null, catalogo: null });

  const cargar = useCallback(async () => {
    if (!almacen.token()) {
      setEstado({ cargando: false, sesion: null, catalogo: null });
      return;
    }
    try {
      const [sesion, catalogo] = await Promise.all([api('/sesion'), api('/catalogo')]);
      setEstado({ cargando: false, sesion, catalogo });
    } catch (err) {
      if (err.status === 401) almacen.borrarToken();
      setEstado({ cargando: false, sesion: null, catalogo: null, error: err.status === 401 ? null : err.message });
    }
  }, []);

  useEffect(() => {
    cargar();
    onSesionVencida(() => {
      almacen.borrarToken();
      setEstado({ cargando: false, sesion: null, catalogo: null });
    });
  }, [cargar]);

  const valor = useMemo(
    () => ({
      ...estado,
      async ingresar(slug, usuario, password) {
        const { token } = await api(`/c/${slug}/auth/login`, { metodo: 'POST', datos: { usuario, password } });
        almacen.guardar(token, slug);
        setEstado((e) => ({ ...e, cargando: true }));
        await cargar();
      },
      salir() {
        almacen.borrarToken();
        setEstado({ cargando: false, sesion: null, catalogo: null });
      },
      recargarCatalogo: async () => {
        const catalogo = await api('/catalogo');
        setEstado((e) => ({ ...e, catalogo }));
      },
      puede: (permiso) => Boolean(estado.sesion?.usuario.permisos.includes(permiso)),
    }),
    [estado, cargar]
  );

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export const useSesion = () => useContext(Ctx);

/** Ayudas para leer el catálogo. */
export function useCatalogo() {
  const { catalogo } = useSesion();
  return useMemo(() => {
    if (!catalogo) return null;
    const caracteristicas = new Map(catalogo.caracteristicas.map((c) => [c.id, c]));
    const opciones = new Map();
    for (const c of catalogo.caracteristicas) for (const o of c.opciones) opciones.set(o.id, { ...o, caracteristicaId: c.id });
    const atributo = (n) => catalogo.atributos.find((a) => a.numero === n) || null;
    return { ...catalogo, caracteristicasPorId: caracteristicas, opcionesPorId: opciones, atributo };
  }, [catalogo]);
}
