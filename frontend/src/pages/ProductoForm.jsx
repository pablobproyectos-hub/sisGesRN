import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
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

  useEffect(() => {
    if (!esEdicion) return;
    api(`/modelos/${id}`)
      .then((f) => {
        setFicha(f);
        setTipoId(f.tipo.id);
        setPrecio(String(f.precio));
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
        const chica = await achicarFoto(a);
        nuevas.push({ archivo: chica, url: URL.createObjectURL(chica) });
      } catch {
        setError('No se pudo leer una de las fotos.');
      }
    }
    setFotosNuevas((f) => [...f, ...nuevas].slice(0, 8));
  };

  const subirFotos = async (modeloId) => {
    for (const f of fotosNuevas) await api(`/modelos/${modeloId}/fotos`, { metodo: 'POST', archivo: f.archivo });
  };

  const pedidoGrilla = grillaAPedido(grilla, cat);
  const totalPrendas = pedidoGrilla.reduce((s, c) => s + c.cantidad, 0);

  const guardar = async (e) => {
    e.preventDefault();
    setError(null);
    if (!tipoId) return setError('Elegí el tipo de producto.');
    if (precio === '' || Number(precio) < 0) return setError('Poné el precio.');
    if (!esEdicion && pedidoGrilla.length === 0 && (cat.atributo(1) || cat.atributo(2))) {
      return setError('Elegí al menos un talle y un color.');
    }
    setGuardando(true);
    const datos = {
      tipoId,
      precio: Number(precio),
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
      navegar(`/c/${slug}/m/${modeloId}${esEdicion ? '' : '?nuevo=1'}`, { replace: true });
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
        <Barra titulo="Editar producto" atras={`/c/${slug}`} />
        <main className="contenido">{error ? <Aviso>{error}</Aviso> : <div className="cargando">Cargando…</div>}</main>
      </>
    );
  }

  const fotosActuales = ficha?.fotos || [];

  return (
    <>
      <Barra titulo={esEdicion ? `Editar ${ficha.codigoBase}` : 'Cargar producto'} atras={`/c/${slug}`} />
      <form className="contenido" onSubmit={guardar} style={{ paddingTop: 14 }}>
        {params.get('duplicado') && (
          <Aviso tipo="info">
            Copia de un modelo, con número nuevo ({ficha?.codigoBase}) y stock en 0. Cambiá lo que sea distinto y después cargá la mercadería desde la ficha.
          </Aviso>
        )}

        {/* Fotos */}
        <div className="campo">
          <span>Fotos</span>
          <div className="carrusel" style={{ paddingBottom: 4 }}>
            {fotosActuales.map((f, i) => (
              <div key={f.id} style={{ position: 'relative', flex: '0 0 130px' }}>
                <img src={f.url} alt="" style={{ width: 130, aspectRatio: '4/5', objectFit: 'cover', borderRadius: 10 }} />
                <div style={{ position: 'absolute', right: 4, top: 4, display: 'flex', gap: 4 }}>
                  {i > 0 && (
                    <button type="button" className="icono-btn" style={{ background: '#fffd', width: 36, height: 36 }} aria-label="Usar como principal" onClick={() => principal(f.id)}>
                      <IconoEstrella />
                    </button>
                  )}
                  <button type="button" className="icono-btn" style={{ background: '#fffd', width: 36, height: 36 }} aria-label="Borrar foto" onClick={() => borrarFoto(f.id)}>
                    <IconoBasura />
                  </button>
                </div>
              </div>
            ))}
            {fotosNuevas.map((f, i) => (
              <div key={f.url} style={{ position: 'relative', flex: '0 0 130px' }}>
                <img src={f.url} alt="" style={{ width: 130, aspectRatio: '4/5', objectFit: 'cover', borderRadius: 10 }} />
                <button
                  type="button"
                  className="icono-btn"
                  style={{ position: 'absolute', right: 4, top: 4, background: '#fffd', width: 36, height: 36 }}
                  aria-label="Quitar foto"
                  onClick={() => setFotosNuevas((l) => l.filter((_, j) => j !== i))}
                >
                  <IconoBasura />
                </button>
              </div>
            ))}
            {fotosActuales.length + fotosNuevas.length < 8 && (
              <button
                type="button"
                onClick={() => inputFoto.current.click()}
                style={{ flex: '0 0 130px', aspectRatio: '4/5', borderRadius: 10, border: '2px dashed var(--borde)', background: 'var(--superficie)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6, color: 'var(--tinta-2)' }}
              >
                <IconoCamara />
                <span style={{ fontSize: '0.85rem' }}>Sacar o elegir foto</span>
              </button>
            )}
          </div>
          <input
            ref={inputFoto}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic"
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
          <span>Tipo de producto</span>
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

        <div style={{ display: 'grid', gridTemplateColumns: puede('ver_costos') && verDetalles ? '1fr 1fr' : '1fr', gap: 12 }}>
          <label className="campo">
            <span>Precio de venta</span>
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
          {puede('ver_costos') && verDetalles && (
            <label className="campo">
              <span>Costo (opcional)</span>
              <input className="input input--precio num" type="number" inputMode="decimal" min="0" step="any" placeholder="$ 0" value={costo} onChange={(e) => setCosto(e.target.value)} />
            </label>
          )}
        </div>

        {/* Cantidades (solo al cargar; después se suma desde la ficha) */}
        {!esEdicion && (
          <section className="tarjeta" style={{ marginBottom: 14 }}>
            <h2 style={{ marginBottom: 12 }}>Cantidades</h2>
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
        <button className="btn btn--primario btn--ancho btn--grande" disabled={guardando}>
          {guardando ? 'Guardando…' : esEdicion ? 'Guardar cambios' : totalPrendas ? `Guardar (${totalPrendas} ${totalPrendas === 1 ? 'prenda' : 'prendas'})` : 'Guardar producto'}
        </button>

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
