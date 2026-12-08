import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { api } from '../lib/api';
import { plural } from '../lib/formato';
import { useCatalogo, useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, EstadoVacio, Hoja, useTostada } from '../components/Comunes';
import { IconoMas } from '../components/Iconos';

/**
 * Configuración del catálogo del comercio: tipos de producto, sus
 * características (con opciones) y los valores de talle y color. Nada se
 * borra: se oculta, para no romper productos ya cargados.
 * Cada elemento es una fila; al tocarla se abre una hoja para editarlo.
 */
export default function Config() {
  const { slug } = useParams();
  const cat = useCatalogo();
  const { recargarCatalogo } = useSesion();
  const [pestania, setPestania] = useState('tipos');
  const [error, setError] = useState(null);
  const [hoja, setHoja] = useState(null); // { clase, id?, atributo? }
  const [tostada, avisar] = useTostada();

  if (!cat) return null;

  // Ejecuta un cambio, recarga el catálogo y avisa. Devuelve true si salió bien.
  const hacer = async (fn, mensaje = 'Guardado') => {
    setError(null);
    try {
      await fn();
      await recargarCatalogo();
      avisar(mensaje);
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  };

  const pestanias = [
    ['tipos', 'Tipos', cat.tipos.filter((x) => x.activo).length],
    ['caracteristicas', 'Características', cat.caracteristicas.length],
    ...cat.atributos.map((a) => [`a${a.numero}`, plural(a.nombre), a.valores.filter((v) => v.activo).length]),
  ];
  const atributo = cat.atributos.find((a) => pestania === `a${a.numero}`);
  const cerrar = () => setHoja(null);

  return (
    <>
      <Barra titulo="Tipos y características" atras={`/c/${slug}/configuracion`} />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <div className="secciones" role="tablist">
          {pestanias.map(([k, t, n]) => (
            <button key={k} type="button" role="tab" aria-selected={pestania === k} className="secciones__item" onClick={() => setPestania(k)}>
              {t} <span className="secciones__cuenta">{n}</span>
            </button>
          ))}
        </div>
        <Aviso>{error}</Aviso>

        {pestania === 'tipos' && (
          <Bloque
            titulo="Tipos de producto"
            ayuda="Cada tipo elige qué características se completan al cargar un producto (y cuáles arman el nombre)."
            agregar="Nuevo tipo"
            onAgregar={() => setHoja({ clase: 'tipo' })}
            vacio={!cat.tipos.length}
          >
            {cat.tipos.map((t) => (
              <Fila
                key={t.id}
                apagada={!t.activo}
                titulo={t.nombre}
                detalle={t.caracteristicas.length ? `${t.caracteristicas.length} ${t.caracteristicas.length === 1 ? 'característica' : 'características'}` : 'Sin características'}
                activo={t.activo}
                onAlternar={() => hacer(() => api(`/catalogo/tipos/${t.id}`, { metodo: 'PUT', datos: { activo: !t.activo } }), t.activo ? 'Tipo oculto' : 'Tipo visible')}
                onAbrir={() => setHoja({ clase: 'tipo', id: t.id })}
              />
            ))}
          </Bloque>
        )}

        {pestania === 'caracteristicas' && (
          <Bloque
            titulo="Características"
            ayuda="Son los datos que describen a un producto: cuello, manga, estampa… Cada una tiene sus opciones."
            agregar="Nueva característica"
            onAgregar={() => setHoja({ clase: 'caracteristica' })}
            vacio={!cat.caracteristicas.length}
          >
            {cat.caracteristicas.map((c) => (
              <Fila
                key={c.id}
                apagada={!c.activo}
                titulo={c.nombre}
                detalle={`${c.multiple ? 'Varias' : 'Una sola'} · ${c.opciones.filter((o) => o.activo).length} opciones`}
                onAbrir={() => setHoja({ clase: 'caracteristica', id: c.id })}
              />
            ))}
          </Bloque>
        )}

        {atributo && (
          <Bloque
            titulo={plural(atributo.nombre)}
            ayuda={`El código corto va dentro del código del producto (ej. 0147-${atributo.numero === 2 ? 'MN' : 'M'}) y no se puede cambiar una vez creado.`}
            agregar={`Nuevo ${atributo.nombre.toLowerCase()}`}
            onAgregar={() => setHoja({ clase: 'valor', atributo: atributo.numero })}
            vacio={!atributo.valores.length}
          >
            {atributo.valores.map((v) => (
              <Fila
                key={v.id}
                apagada={!v.activo}
                muestra={v.colorHex}
                titulo={v.nombre}
                pildora={v.codigo}
                activo={v.activo}
                onAlternar={() => hacer(() => api(`/catalogo/valores/${v.id}`, { metodo: 'PUT', datos: { activo: !v.activo } }), v.activo ? 'Oculto' : 'Visible')}
                onAbrir={() => setHoja({ clase: 'valor', id: v.id, atributo: atributo.numero })}
              />
            ))}
          </Bloque>
        )}
      </main>

      {hoja?.clase === 'tipo' && <HojaTipo cat={cat} id={hoja.id} hacer={hacer} onCerrar={cerrar} />}
      {hoja?.clase === 'caracteristica' && <HojaCaracteristica cat={cat} id={hoja.id} hacer={hacer} onCerrar={cerrar} />}
      {hoja?.clase === 'valor' && <HojaValor atributo={cat.atributos.find((a) => a.numero === hoja.atributo)} id={hoja.id} hacer={hacer} onCerrar={cerrar} />}
      {tostada}
    </>
  );
}

/** Tarjeta de una sección: título, ayuda, botón de alta y la lista de filas. */
function Bloque({ titulo, ayuda, agregar, onAgregar, vacio, children }) {
  return (
    <section className="seccion">
      <div className="lista-cabeza">
        <h2>{titulo}</h2>
        <button type="button" className="btn btn--acento btn--chico2" onClick={onAgregar}>
          <IconoMas /> {agregar}
        </button>
      </div>
      <p className="muy-tenue" style={{ margin: '0 2px 12px' }}>
        {ayuda}
      </p>
      {vacio ? <EstadoVacio icono={<IconoMas />} titulo="Todavía no hay nada">{`Tocá “${agregar}” para empezar.`}</EstadoVacio> : <div className="lista-filas">{children}</div>}
    </section>
  );
}

/** Una fila tocable (abre el editor) con un interruptor opcional para ocultar/mostrar. */
function Fila({ titulo, detalle, pildora, muestra, apagada, activo, onAlternar, onAbrir }) {
  return (
    <div className={`fila-config${apagada ? ' fila-config--apagada' : ''}`}>
      <button type="button" className="fila-config__cuerpo" onClick={onAbrir}>
        {muestra ? <span className="muestra muestra--grande" style={{ background: muestra }} /> : <span className="fila-config__ficha" aria-hidden="true">{String(titulo).trim().charAt(0).toUpperCase()}</span>}
        <span className="fila-config__texto">
          <strong>{titulo}</strong>
          {detalle && <small>{detalle}</small>}
        </span>
        {pildora && <span className="codigo pildora-codigo">{pildora}</span>}
        <svg className="fila-config__flecha" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>
      </button>
      {onAlternar && (
        <label className="interruptor interruptor--solo" aria-label={`${activo ? 'Ocultar' : 'Mostrar'} ${titulo}`}>
          <input type="checkbox" checked={Boolean(activo)} onChange={onAlternar} />
        </label>
      )}
    </div>
  );
}

function HojaTipo({ cat, id, hacer, onCerrar }) {
  const tipo = cat.tipos.find((t) => t.id === id);
  const [nombre, setNombre] = useState(tipo?.nombre || '');
  const [guardando, setGuardando] = useState(false);
  const nuevo = !tipo;

  const guardarNombre = async () => {
    const n = nombre.trim();
    if (!n) return;
    setGuardando(true);
    const ok = await hacer(() => (nuevo ? api('/catalogo/tipos', { metodo: 'POST', datos: { nombre: n } }) : api(`/catalogo/tipos/${id}`, { metodo: 'PUT', datos: { nombre: n } })), nuevo ? 'Tipo agregado' : 'Guardado');
    setGuardando(false);
    if (ok) onCerrar();
  };
  const cambiarCaracteristicas = (lista) => hacer(() => api(`/catalogo/tipos/${id}`, { metodo: 'PUT', datos: { caracteristicas: lista } }), 'Guardado');
  const [plantillas, setPlantillas] = useState([]);
  useEffect(() => {
    if (nuevo) api('/catalogo/plantillas').then(setPlantillas).catch(() => {});
  }, [nuevo]);
  const usarPlantilla = async (p) => {
    setGuardando(true);
    const ok = await hacer(() => api(`/catalogo/plantillas/${p.clave}`, { metodo: 'POST' }), `${p.nombre} agregado, con sus características`);
    setGuardando(false);
    if (ok) onCerrar();
  };
  const duplicar = async () => {
    setGuardando(true);
    const ok = await hacer(() => api(`/catalogo/tipos/${id}/duplicar`, { metodo: 'POST', datos: {} }), 'Copia creada: renombrala y ajustala');
    setGuardando(false);
    if (ok) onCerrar();
  };
  const talles = cat.atributo(1);
  const cambiarTalles = (lista) => hacer(() => api(`/catalogo/tipos/${id}`, { metodo: 'PUT', datos: { talles: lista } }), 'Guardado');

  return (
    <Hoja titulo={nuevo ? 'Nuevo tipo' : 'Editar tipo'} onCerrar={onCerrar}>
      {nuevo && plantillas.filter((p) => !cat.tipos.some((x) => x.nombre.toLowerCase() === p.nombre.toLowerCase())).length > 0 && (
        <>
          <p className="rotulo-seccion" style={{ marginTop: 0 }}>Empezá desde una plantilla</p>
          <p className="muy-tenue" style={{ margin: '0 0 10px' }}>Ya trae las características, sus opciones y los talles de siempre. Después lo ajustás.</p>
          <div className="plantillas">
            {plantillas.filter((p) => !cat.tipos.some((x) => x.nombre.toLowerCase() === p.nombre.toLowerCase())).map((p) => (
              <button key={p.clave} type="button" className="plantilla" disabled={guardando} onClick={() => usarPlantilla(p)}>
                <strong>{p.nombre}</strong>
                <small>{p.caracteristicas.length ? p.caracteristicas.join(' · ') : 'Sin características'}</small>
              </button>
            ))}
          </div>
          <p className="rotulo-seccion" style={{ marginTop: 18 }}>O armalo de cero</p>
        </>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          guardarNombre();
        }}
      >
        <label className="campo">
          <span>Nombre del tipo</span>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Campera" maxLength={60} autoFocus={nuevo} />
        </label>
        {nuevo && <p className="muy-tenue">Después de crearlo vas a poder elegir qué características usa.</p>}
        {(nombre.trim() !== (tipo?.nombre || '') || nuevo) && (
          <button type="submit" className="btn btn--primario btn--ancho" disabled={guardando || !nombre.trim()}>
            {guardando ? 'Guardando…' : nuevo ? 'Crear tipo' : 'Guardar nombre'}
          </button>
        )}
      </form>

      {!nuevo && talles && talles.valores.length > 0 && (
        <>
          <p className="rotulo-seccion" style={{ marginTop: 18 }}>{plural(talles.nombre)} que trae marcados</p>
          <p className="muy-tenue" style={{ margin: '0 0 10px' }}>Al cargar un producto de este tipo, estos ya vienen tildados.</p>
          <div className="chips">
            {talles.valores.filter((v) => v.activo).map((v) => {
              const puesto = (tipo.talles || []).includes(v.id);
              return <Chip key={v.id} activo={puesto} onClick={() => cambiarTalles(puesto ? tipo.talles.filter((x) => x !== v.id) : [...(tipo.talles || []), v.id])}>{v.nombre}</Chip>;
            })}
          </div>
        </>
      )}

      {!nuevo && (
        <>
          <p className="rotulo-seccion" style={{ marginTop: 18 }}>
            Características de este tipo
          </p>
          <div className="grupo-interruptores">
            {cat.caracteristicas.map((c) => {
              const asignada = tipo.caracteristicas.find((x) => x.caracteristicaId === c.id);
              return (
                <div key={c.id} className="interruptor-bloque">
                  <label className="interruptor interruptor--fila">
                    <span>{c.nombre}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(asignada)}
                      onChange={() => cambiarCaracteristicas(asignada ? tipo.caracteristicas.filter((x) => x.caracteristicaId !== c.id) : [...tipo.caracteristicas, { caracteristicaId: c.id, enNombre: true }])}
                    />
                  </label>
                  {asignada && (
                    <label className="subopcion">
                      <input type="checkbox" checked={Boolean(asignada.enNombre)} onChange={() => cambiarCaracteristicas(tipo.caracteristicas.map((x) => (x.caracteristicaId === c.id ? { ...x, enNombre: !x.enNombre } : x)))} />
                      Aparece en el nombre del producto
                    </label>
                  )}
                </div>
              );
            })}
          </div>
          <button type="button" className="btn btn--ancho" style={{ marginTop: 18 }} disabled={guardando} onClick={duplicar}>
            Duplicar este tipo
          </button>
        </>
      )}
    </Hoja>
  );
}

/** "Corta, Larga, Sin manga" o uno por renglón → ['Corta', 'Larga', 'Sin manga'] */
const partirLista = (texto) => [...new Set(texto.split(/[,\n;]/).map((x) => x.trim()).filter(Boolean))];

function HojaCaracteristica({ cat, id, hacer, onCerrar }) {
  const c = cat.caracteristicas.find((x) => x.id === id);
  const nuevo = !c;
  const [nombre, setNombre] = useState(c?.nombre || '');
  const [opcion, setOpcion] = useState('');
  const [editando, setEditando] = useState(null); // { id, nombre }

  const guardarNombre = async () => {
    const n = nombre.trim();
    if (!n) return;
    const ok = await hacer(() => (nuevo ? api('/catalogo/caracteristicas', { metodo: 'POST', datos: { nombre: n, opcionesNuevas: partirLista(opcion) } }) : api(`/catalogo/caracteristicas/${id}`, { metodo: 'PUT', datos: { nombre: n } })), nuevo ? 'Característica agregada' : 'Guardado');
    if (ok && nuevo) onCerrar();
  };
  const agregarOpcion = async (e) => {
    e.preventDefault();
    const lista = partirLista(opcion);
    if (!lista.length) return;
    const ok = await hacer(() => api(`/catalogo/caracteristicas/${id}`, { metodo: 'PUT', datos: { opcionesNuevas: lista } }), lista.length === 1 ? 'Opción agregada' : `${lista.length} opciones agregadas`);
    if (ok) setOpcion('');
  };

  return (
    <Hoja titulo={nuevo ? 'Nueva característica' : c.nombre} onCerrar={onCerrar}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          guardarNombre();
        }}
      >
        <label className="campo">
          <span>Nombre</span>
          <input className="input" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Estampa" maxLength={60} autoFocus={nuevo} />
        </label>
        {nuevo && (
          <label className="campo">
            <span>Opciones (opcional)</span>
            <textarea className="input" rows={3} value={opcion} onChange={(e) => setOpcion(e.target.value)} placeholder="Ej.: Redondo, En V, Polo, Alto" maxLength={600} />
            <small className="muy-tenue">Separadas por coma o una por renglón. Podés agregar más después.</small>
          </label>
        )}
        {(nuevo || nombre.trim() !== c.nombre) && (
          <button type="submit" className="btn btn--primario btn--ancho" disabled={!nombre.trim()}>
            {nuevo ? 'Crear característica' : 'Guardar nombre'}
          </button>
        )}
      </form>

      {!nuevo && (
        <>
          <p className="rotulo-seccion" style={{ marginTop: 18 }}>
            Cómo se elige
          </p>
          <div className="secciones">
            <button type="button" className="secciones__item" aria-selected={!c.multiple} onClick={() => c.multiple && hacer(() => api(`/catalogo/caracteristicas/${id}`, { metodo: 'PUT', datos: { multiple: false } }))}>
              Una sola
            </button>
            <button type="button" className="secciones__item" aria-selected={c.multiple} onClick={() => !c.multiple && hacer(() => api(`/catalogo/caracteristicas/${id}`, { metodo: 'PUT', datos: { multiple: true } }))}>
              Varias
            </button>
          </div>
          <p className="muy-tenue" style={{ marginTop: 6 }}>
            {c.multiple ? 'Se pueden marcar muchas a la vez (ej. Detalles).' : 'Se elige una sola opción (ej. Cuello).'}
          </p>

          <p className="rotulo-seccion" style={{ marginTop: 14 }}>
            Opciones
          </p>
          <div className="grupo-interruptores">
            {c.opciones.map((o) =>
              editando?.id === o.id ? (
                <form
                  key={o.id}
                  className="opcion-edicion"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const n = editando.nombre.trim();
                    if (!n) return;
                    if (await hacer(() => api(`/catalogo/opciones/${o.id}`, { metodo: 'PUT', datos: { nombre: n, activo: true } }))) setEditando(null);
                  }}
                >
                  <input className="input" value={editando.nombre} onChange={(e) => setEditando({ id: o.id, nombre: e.target.value })} maxLength={60} autoFocus />
                  <button type="submit" className="btn btn--primario btn--chico2">
                    Listo
                  </button>
                </form>
              ) : (
                <div key={o.id} className={`opcion-fila${o.activo ? '' : ' fila-config--apagada'}`}>
                  <button type="button" className="opcion-fila__nombre" onClick={() => setEditando({ id: o.id, nombre: o.nombre })}>
                    {o.nombre}
                    <small>Tocá para renombrar</small>
                  </button>
                  <label className="interruptor interruptor--solo" aria-label={`${o.activo ? 'Ocultar' : 'Mostrar'} ${o.nombre}`}>
                    <input type="checkbox" checked={o.activo} onChange={() => hacer(() => api(`/catalogo/opciones/${o.id}`, { metodo: 'PUT', datos: { activo: !o.activo } }))} />
                  </label>
                </div>
              )
            )}
          </div>
          <form className="opcion-alta opcion-alta--varias" onSubmit={agregarOpcion}>
            <textarea className="input" rows={2} value={opcion} onChange={(e) => setOpcion(e.target.value)} placeholder="Nuevas opciones: una o varias, separadas por coma o en renglones distintos" maxLength={600} />
            <button type="submit" className="btn btn--acento" disabled={!partirLista(opcion).length}>
              {partirLista(opcion).length > 1 ? `Agregar ${partirLista(opcion).length}` : 'Agregar'}
            </button>
          </form>
        </>
      )}
    </Hoja>
  );
}

function HojaValor({ atributo, id, hacer, onCerrar }) {
  const v = atributo.valores.find((x) => x.id === id);
  const nuevo = !v;
  const [nombre, setNombre] = useState(v?.nombre || '');
  const [codigo, setCodigo] = useState(v?.codigo || '');
  const [tocoCodigo, setTocoCodigo] = useState(false);
  const singular = atributo.nombre.toLowerCase();

  const alCambiarNombre = (texto) => {
    setNombre(texto);
    if (nuevo && !tocoCodigo) setCodigo(texto.trim().slice(0, atributo.numero === 2 ? 1 : 4).toUpperCase());
  };
  const guardar = async (e) => {
    e.preventDefault();
    const n = nombre.trim();
    const k = codigo.trim();
    if (!n || (nuevo && !k)) return;
    const ok = await hacer(() => (nuevo ? api('/catalogo/valores', { metodo: 'POST', datos: { atributo: atributo.numero, nombre: n, codigo: k } }) : api(`/catalogo/valores/${id}`, { metodo: 'PUT', datos: { nombre: n } })), nuevo ? 'Agregado' : 'Guardado');
    if (ok) onCerrar();
  };

  return (
    <Hoja titulo={nuevo ? `Nuevo ${singular}` : v.nombre} onCerrar={onCerrar}>
      <form onSubmit={guardar}>
        <label className="campo">
          <span>Nombre</span>
          <input className="input" value={nombre} onChange={(e) => alCambiarNombre(e.target.value)} maxLength={40} autoFocus={nuevo} />
        </label>
        <label className="campo">
          <span>Código corto</span>
          <input
            className="input codigo"
            value={codigo}
            onChange={(e) => {
              setTocoCodigo(true);
              setCodigo(e.target.value.toUpperCase());
            }}
            maxLength={4}
            disabled={!nuevo}
            placeholder="Letras o números, hasta 4"
          />
          <small className="muy-tenue">{nuevo ? 'Va dentro del código del producto y después no se puede cambiar.' : 'Ya hay productos que lo usan, por eso no se cambia.'}</small>
        </label>
        <button type="submit" className="btn btn--primario btn--ancho" disabled={!nombre.trim() || (nuevo && !codigo.trim())}>
          {nuevo ? `Agregar ${singular}` : 'Guardar'}
        </button>
      </form>
    </Hoja>
  );
}
