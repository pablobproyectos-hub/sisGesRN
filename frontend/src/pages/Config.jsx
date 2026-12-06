import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { plural } from '../lib/formato';
import { useCatalogo, useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, useTostada } from '../components/Comunes';

/**
 * Configuración del catálogo del comercio: tipos de producto, sus
 * características (con opciones) y los valores de talle y color. Nada se
 * borra: se oculta, para no romper productos ya cargados.
 */
export default function Config() {
  const { slug } = useParams();
  const cat = useCatalogo();
  const { recargarCatalogo } = useSesion();
  const [pestania, setPestania] = useState('tipos');
  const [error, setError] = useState(null);
  const [tostada, avisar] = useTostada();

  if (!cat) return null;

  // Ejecuta un cambio, recarga el catálogo y avisa.
  const hacer = async (fn, mensaje = 'Guardado') => {
    setError(null);
    try {
      await fn();
      await recargarCatalogo();
      avisar(mensaje);
    } catch (e) {
      setError(e.message);
    }
  };
  const pedir = (texto, inicial = '') => {
    const v = window.prompt(texto, inicial);
    return v === null ? null : v.trim();
  };

  const pestanias = [
    ['tipos', 'Tipos'],
    ['caracteristicas', 'Características'],
    ...cat.atributos.map((a) => [`a${a.numero}`, plural(a.nombre)]),
  ];

  return (
    <>
      <Barra titulo="Configuración" atras={`/c/${slug}/mas`} />
      <main className="contenido">
        <div className="pestanias" role="tablist">
          {pestanias.map(([k, t]) => (
            <Chip key={k} activo={pestania === k} onClick={() => setPestania(k)}>
              {t}
            </Chip>
          ))}
        </div>
        <Aviso>{error}</Aviso>

        {pestania === 'tipos' && (
          <section className="tarjeta" style={{ marginTop: 10 }}>
            <p className="muy-tenue" style={{ marginTop: 0 }}>
              Tocá las características que se eligen en cada tipo. Las que están en el nombre arman el nombre automático.
            </p>
            {cat.tipos.map((t) => (
              <div className="config-item" key={t.id} style={{ opacity: t.activo ? 1 : 0.55 }}>
                <div className="config-item__fila">
                  <strong>{t.nombre}</strong>
                  <button type="button" className="btn btn--chico" onClick={() => { const n = pedir('Nombre del tipo', t.nombre); if (n) hacer(() => api(`/catalogo/tipos/${t.id}`, { metodo: 'PUT', datos: { nombre: n } })); }}>
                    Renombrar
                  </button>
                  <button type="button" className="btn btn--chico" onClick={() => hacer(() => api(`/catalogo/tipos/${t.id}`, { metodo: 'PUT', datos: { activo: !t.activo } }))}>
                    {t.activo ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
                <div className="chips" style={{ marginTop: 8 }}>
                  {cat.caracteristicas.map((c) => {
                    const asignada = t.caracteristicas.find((x) => x.caracteristicaId === c.id);
                    return (
                      <Chip
                        key={c.id}
                        activo={Boolean(asignada)}
                        onClick={() => {
                          const lista = asignada ? t.caracteristicas.filter((x) => x.caracteristicaId !== c.id) : [...t.caracteristicas, { caracteristicaId: c.id, enNombre: true }];
                          hacer(() => api(`/catalogo/tipos/${t.id}`, { metodo: 'PUT', datos: { caracteristicas: lista } }));
                        }}
                      >
                        {c.nombre}
                        {asignada && !asignada.enNombre ? ' (no en nombre)' : ''}
                      </Chip>
                    );
                  })}
                </div>
              </div>
            ))}
            <button type="button" className="btn btn--ancho" style={{ marginTop: 12 }} onClick={() => { const n = pedir('Nombre del nuevo tipo (ej. Campera)'); if (n) hacer(() => api('/catalogo/tipos', { metodo: 'POST', datos: { nombre: n } }), 'Tipo agregado'); }}>
              + Agregar tipo
            </button>
          </section>
        )}

        {pestania === 'caracteristicas' && (
          <section className="tarjeta" style={{ marginTop: 10 }}>
            {cat.caracteristicas.map((c) => (
              <div className="config-item" key={c.id} style={{ opacity: c.activo ? 1 : 0.55 }}>
                <div className="config-item__fila">
                  <strong>{c.nombre}</strong>
                  <button type="button" className="btn btn--chico" onClick={() => hacer(() => api(`/catalogo/caracteristicas/${c.id}`, { metodo: 'PUT', datos: { multiple: !c.multiple } }))}>
                    {c.multiple ? 'Varias' : 'Una sola'}
                  </button>
                  <button type="button" className="btn btn--chico" onClick={() => { const n = pedir('Nombre', c.nombre); if (n) hacer(() => api(`/catalogo/caracteristicas/${c.id}`, { metodo: 'PUT', datos: { nombre: n } })); }}>
                    Renombrar
                  </button>
                </div>
                <div className="chips" style={{ marginTop: 8 }}>
                  {c.opciones.map((o) => (
                    <Chip
                      key={o.id}
                      activo={false}
                      onClick={() => {
                        const n = pedir(`Cambiar "${o.nombre}" (dejá vacío para ${o.activo ? 'ocultarla' : 'mostrarla'})`, o.nombre);
                        if (n === null) return;
                        hacer(() => api(`/catalogo/opciones/${o.id}`, { metodo: 'PUT', datos: n ? { nombre: n, activo: true } : { activo: !o.activo } }));
                      }}
                    >
                      <span style={{ textDecoration: o.activo ? 'none' : 'line-through' }}>{o.nombre}</span>
                    </Chip>
                  ))}
                  <Chip onClick={() => { const n = pedir(`Nueva opción de ${c.nombre}`); if (n) hacer(() => api(`/catalogo/caracteristicas/${c.id}`, { metodo: 'PUT', datos: { opcionesNuevas: [n] } }), 'Opción agregada'); }}>
                    + Opción
                  </Chip>
                </div>
              </div>
            ))}
            <button type="button" className="btn btn--ancho" style={{ marginTop: 12 }} onClick={() => { const n = pedir('Nombre de la característica (ej. Estampa)'); if (n) hacer(() => api('/catalogo/caracteristicas', { metodo: 'POST', datos: { nombre: n } }), 'Característica agregada'); }}>
              + Agregar característica
            </button>
            <p className="muy-tenue">“Una sola”: se elige una opción (ej. Cuello). “Varias”: se pueden marcar muchas (ej. Detalles). Para usarla en un tipo, marcala en la pestaña Tipos.</p>
          </section>
        )}

        {cat.atributos.map(
          (a) =>
            pestania === `a${a.numero}` && (
              <section className="tarjeta" style={{ marginTop: 10 }} key={a.numero}>
                <p className="muy-tenue" style={{ marginTop: 0 }}>
                  El código corto va dentro del código del producto (ej. 0147-<strong>M</strong>N). No se puede cambiar una vez que hay productos que lo usan.
                </p>
                {a.valores.map((v) => (
                  <div className="config-item" key={v.id} style={{ opacity: v.activo ? 1 : 0.55 }}>
                    <div className="config-item__fila">
                      {v.colorHex && <span className="muestra" style={{ background: v.colorHex }} />}
                      <strong>{v.nombre}</strong>
                      <span className="codigo tenue">{v.codigo}</span>
                      <button type="button" className="btn btn--chico" onClick={() => { const n = pedir('Nombre', v.nombre); if (n) hacer(() => api(`/catalogo/valores/${v.id}`, { metodo: 'PUT', datos: { nombre: n } })); }}>
                        Renombrar
                      </button>
                      <button type="button" className="btn btn--chico" onClick={() => hacer(() => api(`/catalogo/valores/${v.id}`, { metodo: 'PUT', datos: { activo: !v.activo } }))}>
                        {v.activo ? 'Ocultar' : 'Mostrar'}
                      </button>
                    </div>
                  </div>
                ))}
                <button
                  type="button"
                  className="btn btn--ancho"
                  style={{ marginTop: 12 }}
                  onClick={() => {
                    const nombre = pedir(`Nuevo ${a.nombre.toLowerCase()} (nombre)`);
                    if (!nombre) return;
                    const codigo = pedir('Código corto (letras o números, hasta 4)', nombre.slice(0, a.numero === 2 ? 1 : 4).toUpperCase());
                    if (!codigo) return;
                    hacer(() => api('/catalogo/valores', { metodo: 'POST', datos: { atributo: a.numero, nombre, codigo } }), 'Agregado');
                  }}
                >
                  + Agregar {a.nombre.toLowerCase()}
                </button>
              </section>
            )
        )}
      </main>
      {tostada}
    </>
  );
}
