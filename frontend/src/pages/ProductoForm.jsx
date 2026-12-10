import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { achicarFoto } from '../lib/imagen';
import { useCatalogo, useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip } from '../components/Comunes';
import GrillaCarga, { grillaAPedido } from '../components/GrillaCarga';
import { IconoBasura, IconoCamara, IconoEstrella } from '../components/Iconos';

/**
 * Alta y edición de un producto. Lo mínimo para cargar es foto, tipo,
 * precio y cantidades; las características y la ubicación se pueden
 * completar después.
 */
/** Número de paso que se vuelve un tilde cuando el paso está completo. */
function Num({ n, listo, mostrar }) {
  if (!mostrar) return null;
  return (
    <span className={`paso-num${listo ? ' paso-num--listo' : ''}`} aria-hidden="true">
      {listo ? '✓' : n}
    </span>
  );
}

export default function ProductoForm() {
  const { slug, id } = useParams();
  const [params] = useSearchParams();
  const esEdicion = Boolean(id);
  const navegar = useNavigate();
  const cat = useCatalogo();
  const { puede } = useSesion();

  const [ficha, setFicha] = useState(null);
  const [tipoId, setTipoId] = useState(null);
  const [precio, setPrecio] = useState('');
  const [precioOferta, setPrecioOferta] = useState('');
  const [genero, setGenero] = useState('mujer');
  const [costo, setCosto] = useState('');
  const [ubicacion, setUbicacion] = useState('');
  const [notas, setNotas] = useState('');
  const [opciones, setOpciones] = useState([]);
  const [nombreManual, setNombreManual] = useState(null); // null = automático
  const [grilla, setGrilla] = useState({ v1: [], v2: [], cantidades: {} });
  const [fotosNuevas, setFotosNuevas] = useState([]); // { archivo, url }
  const [verDetalles, setVerDetalles] = useState(esEdicion);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const inputFoto = useRef(null);

  // Producto nuevo: todos los colores ya marcados (este local tiene pocos); los talles se tocan.
  useEffect(() => {
    if (!cat || esEdicion) return;
    const a2 = cat.atributo(2);
    if (a2) setGrilla((g) => ({ ...g, v2: a2.valores.filter((v) => v.activo).map((v) => v.id) }));
  }, [cat, esEdicion]);

  // Producto nuevo: al elegir el tipo se tildan los talles que ese tipo trae por defecto.
  useEffect(() => {
    if (esEdicion || !cat || !tipoId) return;
    const t = cat.tipos.find((x) => x.id === tipoId);
    const activos = new Set((cat.atributo(1)?.valores || []).filter((v) => v.activo).map((v) => v.id));
    const sugeridos = (t?.talles || []).filter((x) => activos.has(x));
    if (sugeridos.length) setGrilla((g) => ({ ...g, v1: sugeridos }));
  }, [tipoId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!esEdicion) return;
    api(`/modelos/${id}`)
      .then((f) => {
        setFicha(f);
        setTipoId(f.tipo.id);
        setPrecio(String(f.precio));
        setPrecioOferta(f.precioOferta === null || f.precioOferta === undefined ? '' : String(f.precioOferta));
        setGenero(f.genero);
        setCosto(f.costo === null || f.costo === undefined ? '' : String(f.costo));
        setUbicacion(f.ubicacion || '');
        setNotas(f.notas || '');
        setOpciones(f.opciones.map((o) => o.id));
        setNombreManual(f.nombreAuto ? null : f.nombre);
      })
      .catch((e) => setError(e.message));
  }, [esEdicion, id]);

  useEffect(() => () => fotosNuevas.forEach((f) => URL.revokeObjectURL(f.url)), []); // eslint-disable-line react-hooks/exhaustive-deps

  const tipo = cat?.tipos.find((t) => t.id === tipoId);
  const caracteristicasDelTipo = useMemo(() => {
    if (!tipo || !cat) return [];
    return tipo.caracteristicas.map((tc) => ({ ...cat.caracteristicasPorId.get(tc.caracteristicaId), enNombre: tc.enNombre })).filter((c) => c.id && c.activo);
  }, [tipo, cat]);

  const nombreAuto = useMemo(() => {
    if (!tipo) return '';
    const partes = [tipo.nombre];
    for (const c of caracteristicasDelTipo) {
      if (!c.enNombre) continue;
      for (const o of c.opciones) if (opciones.includes(o.id)) partes.push(o.nombre.length > 1 && o.nombre[1] === o.nombre[1].toLowerCase() ? o.nombre[0].toLowerCase() + o.nombre.slice(1) : o.nombre);
    }
    return partes.join(' ');
  }, [tipo, caracteristicasDelTipo, opciones]);

  if (!cat) return null;

  const elegirOpcion = (c, opcionId) => {
    setOpciones((lista) => {
      if (lista.includes(opcionId)) return lista.filter((x) => x !== opcionId);
      if (c.multiple) return [...lista, opcionId];
      const delGrupo = c.opciones.map((o) => o.id);
      return [...lista.filter((x) => !delGrupo.includes(x)), opcionId];
    });
  };

  const agregarFotos = async (archivos) => {
    const nuevas = [];
    for (const a of archivos) {
      try {
        if (a.type.startsWith('video/')) {
          if (a.size > 25 * 1024 * 1024) throw new Error('El video pesa más de 25 MB. Probá con uno más corto.');
          nuevas.push({ archivo: a, url: URL.createObjectURL(a), video: true, colorId: '' });
        } else {
          const chica = await achicarFoto(a);
          nuevas.push({ archivo: chica, url: URL.createObjectURL(chica), colorId: '' });
        }
      } catch (err) {
        setError(err?.message?.includes('video') ? err.message : 'No se pudo leer una de las fotos.');
      }
    }
    setFotosNuevas((f) => [...f, ...nuevas].slice(0, 12));
  };

  const subirFotos = async (modeloId) => {
    for (const f of fotosNuevas) await api(`/modelos/${modeloId}/fotos`, { metodo: 'POST', archivo: f.archivo, campos: { colorId: f.colorId } });
  };

  const pedidoGrilla = grillaAPedido(grilla, cat);
  const totalPrendas = pedidoGrilla.reduce((s, c) => s + c.cantidad, 0);

  const guardar = async (e) => {
    e.preventDefault();
    setError(null);
    if (!tipoId) return setError('Elegí el tipo de producto.');
    if (precio === '' || Number(precio) < 0) return setError('Poné el precio.');
    if (precioOferta !== '' && Number(precioOferta) >= Number(precio)) return setError('El precio de oportunidad tiene que ser menor que el precio de venta.');
    if (!esEdicion && pedidoGrilla.length === 0 && (cat.atributo(1) || cat.atributo(2))) {
      return setError('Elegí al menos un talle y un color.');
    }
    setGuardando(true);
    const datos = {
      tipoId,
      precio: Number(precio),
      precioOferta: precioOferta === '' ? null : Number(precioOferta),
      genero,
      ubicacion,
      notas,
      opciones,
      ...(puede('ver_costos') ? { costo: costo === '' ? null : Number(costo) } : {}),
      ...(nombreManual !== null && nombreManual.trim() ? { nombre: nombreManual.trim() } : { nombreAuto: true }),
    };
    try {
      let modeloId = id;
      if (esEdicion) {
        await api(`/modelos/${id}`, { metodo: 'PUT', datos });
      } else {
        // Si no cargó cantidades, igual se crean las combinaciones elegidas (con 0).
        const cantidades = totalPrendas > 0 ? pedidoGrilla : grillaAPedido(grilla, cat, { incluirCeros: true });
        ({ id: modeloId } = await api('/modelos', { metodo: 'POST', datos: { ...datos, cantidades } }));
      }
      await subirFotos(modeloId);
      navegar(`/panel/m/${modeloId}${esEdicion ? '' : '?nuevo=1'}`, { replace: true });
    } catch (err) {
      setError(err.message);
      setGuardando(false);
    }
  };

  const cambiarVisibilidad = async () => {
    try {
      const nueva = await api(`/modelos/${id}`, { metodo: 'PUT', datos: { activo: !ficha.activo } });
      setFicha(nueva);
    } catch (err) {
      setError(err.message);
    }
  };

  const borrarFoto = async (fotoId) => {
    try {
      await api(`/modelos/${id}/fotos/${fotoId}`, { metodo: 'DELETE' });
      setFicha((f) => ({ ...f, fotos: f.fotos.filter((x) => x.id !== fotoId) }));
    } catch (err) {
      setError(err.message);
    }
  };
  const colorDeFoto = async (fotoId, colorId) => {
    try {
      await api(`/modelos/${id}/fotos/${fotoId}/color`, { metodo: 'PUT', datos: { colorId: colorId || null } });
      setFicha((f) => ({ ...f, fotos: f.fotos.map((x) => (x.id === fotoId ? { ...x, colorId: colorId ? Number(colorId) : null } : x)) }));
    } catch (err) {
      setError(err.message);
    }
  };
  const principal = async (fotoId) => {
    try {
      await api(`/modelos/${id}/fotos/${fotoId}/principal`, { metodo: 'PUT' });
      setFicha((f) => ({ ...f, fotos: [f.fotos.find((x) => x.id === fotoId), ...f.fotos.filter((x) => x.id !== fotoId)] }));
    } catch (err) {
      setError(err.message);
    }
  };

  if (esEdicion && !ficha) {
    return (
      <>
        <Barra titulo="Editar producto" atras={`/panel`} />
        <main className="contenido">{error ? <Aviso>{error}</Aviso> : <div className="cargando">Cargando…</div>}</main>
      </>
    );
  }

  const fotosActuales = ficha?.fotos || [];
  const coloresFoto = (cat.atributo(2)?.valores || []).filter((v) => v.activo);
  const SelectorColor = ({ valor, onChange }) =>
    coloresFoto.length ? (
      <select className="foto-tile__color" aria-label="Color de esta foto" value={valor || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">Todos los colores</option>
        {coloresFoto.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
      </select>
    ) : null;
  const Medio = ({ f }) => (f.tipo === 'video' || f.video ? <video src={f.url} muted playsInline preload="metadata" /> : <img src={f.url} alt="" />);

  return (
    <>
      <Barra titulo={esEdicion ? `Editar ${ficha.codigoBase}` : 'Cargar producto'} atras={`/panel`} />
      <form className="contenido" onSubmit={guardar} style={{ paddingTop: 14 }}>
        {params.get('duplicado') && (
          <Aviso tipo="info">
            Copia de un modelo, con número nuevo ({ficha?.codigoBase}) y stock en 0. Cambiá lo que sea distinto y después cargá la mercadería desde la ficha.
          </Aviso>
        )}

        {/* Fotos */}
        <div className="campo">
          <span className="paso-titulo"><Num n={1} listo={fotosActuales.length + fotosNuevas.length > 0} mostrar={!esEdicion} />Fotos y videos</span>
          <div className="carrusel" style={{ paddingBottom: 4 }}>
            {fotosActuales.map((f, i) => (
              <div key={f.id} className="foto-tile">
                <Medio f={f} />
                {i === 0 && <span className="foto-tile__principal">Principal</span>}
                {f.tipo === 'video' && <span className="foto-tile__principal" style={{ left: 'auto', right: 6 }}>Video</span>}
                <div className="foto-tile__acciones">
                  {i > 0 && (
                    <button type="button" className="icono-btn" aria-label="Usar como principal" onClick={() => principal(f.id)}>
                      <IconoEstrella />
                    </button>
                  )}
                  <button type="button" className="icono-btn" aria-label="Borrar foto" onClick={() => borrarFoto(f.id)}>
                    <IconoBasura />
                  </button>
                </div>
                <SelectorColor valor={f.colorId} onChange={(c) => colorDeFoto(f.id, c)} />
              </div>
            ))}
            {fotosNuevas.map((f, i) => (
              <div key={f.url} className="foto-tile">
                <Medio f={f} />
                <button
                  type="button"
                  className="icono-btn"
                  style={{ position: 'absolute', right: 4, top: 4 }}
                  aria-label="Quitar foto"
                  onClick={() => setFotosNuevas((l) => l.filter((_, j) => j !== i))}
                >
                  <IconoBasura />
                </button>
                <SelectorColor valor={f.colorId} onChange={(c) => setFotosNuevas((l) => l.map((x, j) => (j === i ? { ...x, colorId: c } : x)))} />
              </div>
            ))}
            {fotosActuales.length + fotosNuevas.length < 12 && (
              <button
                type="button"
                onClick={() => inputFoto.current.click()}
                className="foto-agregar"
              >
                <IconoCamara />
                <span>Foto o video</span>
              </button>
            )}
          </div>
          <input
            ref={inputFoto}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,video/mp4,video/webm"
            multiple
            hidden
            onChange={(e) => {
              agregarFotos([...e.target.files]);
              e.target.value = '';
            }}
          />
        </div>

        {/* Tipo */}
        <div className="campo">
          <span className="paso-titulo"><Num n={2} listo={Boolean(tipoId)} mostrar={!esEdicion} />Tipo de producto</span>
          <div className="chips">
            {cat.tipos
              .filter((t) => t.activo || t.id === tipoId)
              .map((t) => (
                <Chip key={t.id} activo={tipoId === t.id} onClick={() => setTipoId(t.id)}>
                  {t.nombre}
                </Chip>
              ))}
          </div>
        </div>

        {/* En qué parte del menú de la tienda aparece */}
        <div className="campo">
          <span>Para quién es</span>
          <div className="chips">
            {[['mujer', 'Mujer'], ['hombre', 'Hombre'], ['unisex', 'Unisex (las dos)']].map(([valor, nombre]) => (
              <Chip key={valor} activo={genero === valor} onClick={() => setGenero(valor)}>
                {nombre}
              </Chip>
            ))}
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: puede('ver_costos') ? '1fr 1fr' : '1fr', gap: 12 }}>
          <label className="campo">
            <span className="paso-titulo"><Num n={3} listo={Number(precio) > 0} mostrar={!esEdicion} />Precio de venta</span>
            <input
              className="input input--precio num"
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              placeholder="$ 0"
              value={precio}
              onChange={(e) => setPrecio(e.target.value)}
              disabled={esEdicion && !puede('cambiar_precios')}
            />
          </label>
          {puede('ver_costos') && (
            <label className="campo">
              <span className="paso-titulo">Precio de costo <small className="muy-tenue">(opcional)</small></span>
              <input className="input input--precio num" type="number" inputMode="decimal" min="0" step="any" placeholder="$ 0" value={costo} onChange={(e) => setCosto(e.target.value)} />
            </label>
          )}
        </div>

        <label className="campo">
          <span>Precio de oportunidad <small className="muy-tenue">(opcional: la prenda aparece en “Oportunidades” de la tienda)</small></span>
          <input
            className="input num"
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            placeholder="Vacío = sin descuento"
            value={precioOferta}
            onChange={(e) => setPrecioOferta(e.target.value)}
            disabled={esEdicion && !puede('cambiar_precios')}
          />
        </label>

        {/* Cantidades (solo al cargar; después se suma desde la ficha) */}
        {!esEdicion && (
          <section className="tarjeta" style={{ marginBottom: 14 }}>
            <h2 className="paso-titulo" style={{ marginBottom: 12 }}><Num n={4} listo={totalPrendas > 0} mostrar />Cantidades</h2>
            <GrillaCarga valor={grilla} onCambiar={setGrilla} />
          </section>
        )}

        {!verDetalles ? (
          <button type="button" className="btn btn--ancho" onClick={() => setVerDetalles(true)} style={{ marginBottom: 14 }}>
            + Características, ubicación y más (opcional)
          </button>
        ) : (
          <section className="tarjeta" style={{ marginBottom: 14 }}>
            <h2 style={{ marginBottom: 12 }}>Características</h2>
            {!tipo && <p className="muy-tenue">Elegí el tipo para ver sus características.</p>}
            {caracteristicasDelTipo.map((c) => (
              <div key={c.id} className="campo">
                <span>
                  {c.nombre} {c.multiple && <span className="muy-tenue">· podés elegir varias</span>}
                </span>
                <div className="chips">
                  {c.opciones
                    .filter((o) => o.activo || opciones.includes(o.id))
                    .map((o) => (
                      <Chip key={o.id} activo={opciones.includes(o.id)} onClick={() => elegirOpcion(c, o.id)}>
                        {o.nombre}
                      </Chip>
                    ))}
                </div>
              </div>
            ))}

            <label className="campo">
              <span>Nombre</span>
              <input
                className="input"
                value={nombreManual ?? nombreAuto}
                onChange={(e) => setNombreManual(e.target.value)}
                placeholder="Se arma solo con el tipo y las características"
                maxLength={160}
              />
              {nombreManual !== null && (
                <button type="button" className="btn btn--chico" style={{ alignSelf: 'flex-start' }} onClick={() => setNombreManual(null)}>
                  Volver al nombre automático
                </button>
              )}
            </label>
            <label className="campo">
              <span>Ubicación en el local</span>
              <input className="input" value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} placeholder="Ej. Perchero 3" maxLength={80} list="ubicaciones" />
              <datalist id="ubicaciones">
                {['Perchero 1', 'Perchero 2', 'Perchero 3', 'Estante A', 'Estante B', 'Vidriera', 'Depósito'].map((u) => (
                  <option key={u} value={u} />
                ))}
              </datalist>
            </label>
            <label className="campo">
              <span>Notas</span>
              <textarea className="input" rows={2} value={notas} onChange={(e) => setNotas(e.target.value)} maxLength={2000} />
            </label>
          </section>
        )}

        <Aviso>{error}</Aviso>
        <div className="guardar-fijo">
          {!esEdicion && (tipo || Number(precio) > 0 || totalPrendas > 0) && (
            <div className="guardar-fijo__resumen una-linea">
              {[tipo?.nombre, Number(precio) > 0 && plata(precio), totalPrendas > 0 && `${totalPrendas} ${totalPrendas === 1 ? 'prenda' : 'prendas'}`].filter(Boolean).join(' · ')}
            </div>
          )}
          <button className="btn btn--primario btn--ancho btn--grande" disabled={guardando}>
            {guardando ? 'Guardando…' : esEdicion ? 'Guardar cambios' : 'Guardar producto'}
          </button>
        </div>

        {esEdicion && (
          <div className="tarjeta" style={{ marginTop: 20 }}>
            <h2>{ficha.activo ? 'Ocultar producto' : 'Producto oculto'}</h2>
            <p className="muy-tenue">
              {ficha.activo ? 'Deja de aparecer en búsquedas, pero no se borra: su historial queda guardado.' : 'No aparece en las búsquedas. Podés volver a mostrarlo.'}
            </p>
            <button type="button" className="btn" onClick={cambiarVisibilidad}>
              {ficha.activo ? 'Ocultar' : 'Volver a mostrar'}
            </button>
          </div>
        )}
      </form>
    </>
  );
}
