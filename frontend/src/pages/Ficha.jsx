import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { fechaHora, plata, TIPOS_MOVIMIENTO } from '../lib/formato';
import { useCatalogo, useSesion } from '../lib/sesion';
import { useCarrito } from '../lib/carrito';
import { Barra } from '../components/Layout';
import { Aviso, BadgeStock, Hoja, Paso, useTostada } from '../components/Comunes';
import Carrusel from '../components/Carrusel';
import GrillaStock from '../components/GrillaStock';
import GrillaCarga, { grillaAPedido } from '../components/GrillaCarga';
import { IconoCaja, IconoCarrito, IconoCopiar, IconoEditar, IconoEtiqueta, IconoHistorial, IconoUbicacion } from '../components/Iconos';

export default function Ficha() {
  const { slug, id } = useParams();
  const [params] = useSearchParams();
  const navegar = useNavigate();
  const { puede } = useSesion();
  const cat = useCatalogo();
  const carrito = useCarrito();
  const [ficha, setFicha] = useState(null);
  const [error, setError] = useState(null);
  const [variante, setVariante] = useState(null);
  const [hoja, setHoja] = useState(null); // 'cargar' | 'historial'
  const [tostada, avisar] = useTostada();
  const marcada = Number(params.get('v')) || null;

  const cargar = useCallback(() => api(`/modelos/${id}`).then(setFicha).catch((e) => setError(e.message)), [id]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  if (error) return (<><Barra titulo="Producto" atras={`/c/${slug}`} /><main className="contenido"><Aviso>{error}</Aviso></main></>);
  if (!ficha || !cat) return <><Barra titulo="Producto" atras={`/c/${slug}`} /><div className="cargando">Cargando…</div></>;

  const detalle = (v) => [v.valor1?.nombre, v.valor2?.nombre].filter(Boolean).join(' · ');
  const agregarAVenta = (v) => {
    carrito.agregar({ varianteId: v.id, codigo: v.codigo, nombre: ficha.nombre, detalle: detalle(v), precio: ficha.precio, stock: v.stock, foto: ficha.fotos[0]?.url || null });
    setVariante(null);
    avisar(`${v.codigo} agregado a la venta`);
  };

  const duplicar = async () => {
    try {
      const { id: nuevo } = await api(`/modelos/${ficha.id}/duplicar`, { metodo: 'POST' });
      navegar(`/c/${slug}/m/${nuevo}/editar?duplicado=1`);
    } catch (e) {
      avisar(e.message);
    }
  };

  // Características agrupadas: "Cuello: V · Detalles: brillos, flecos"
  const grupos = new Map();
  for (const o of ficha.opciones) {
    if (!grupos.has(o.caracteristica)) grupos.set(o.caracteristica, []);
    grupos.get(o.caracteristica).push(o.nombre);
  }

  return (
    <>
      <Barra
        titulo={ficha.codigoBase}
        atras={`/c/${slug}`}
        acciones={
          puede('editar_productos') && (
            <Link className="icono-btn" to={`/c/${slug}/m/${ficha.id}/editar`} aria-label="Editar">
              <IconoEditar />
            </Link>
          )
        }
      />
      <main className="contenido" style={{ paddingTop: 14 }}>
        {params.get('nuevo') && (
          <div className="aviso aviso--ok" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ flex: 1 }}>
              Producto cargado con el número <strong className="codigo">{ficha.codigoBase}</strong>.
            </span>
            <Link className="btn btn--chico" to={`/c/${slug}/etiquetas?modelo=${ficha.id}`}>
              Imprimir etiquetas
            </Link>
          </div>
        )}
        {!ficha.activo && <Aviso tipo="info">Este producto está oculto: no aparece en las búsquedas.</Aviso>}
        <div className="ficha-cabeza">
          <Carrusel urls={ficha.fotos.map((f) => f.url)} alt={ficha.nombre} />

          <div className="ficha-info">
            <span className="codigo muy-tenue">
              Modelo {ficha.codigoBase} · {ficha.tipo.nombre}
            </span>
            <h1 style={{ marginTop: 2 }}>{ficha.nombre}</h1>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
              <span className="precio-grande num">{plata(ficha.precio)}</span>
              <BadgeStock stock={ficha.stockTotal} />
            </div>
            {ficha.costo > 0 && ficha.precio > 0 && (
              <p className="muy-tenue" style={{ margin: '4px 0 0' }}>
                Costo {plata(ficha.costo)} · ganás {plata(ficha.precio - ficha.costo)} por prenda ({Math.round(((ficha.precio - ficha.costo) / ficha.precio) * 100)} % del precio)
              </p>
            )}
            {ficha.ubicacion && (
              <p className="ficha-ubicacion">
                <IconoUbicacion /> {ficha.ubicacion}
              </p>
            )}
          </div>
        </div>

        <section className="seccion tarjeta">
          <h2>Stock</h2>
          <p className="muy-tenue" style={{ margin: '2px 0 8px' }}>
            Tocá una casilla para vender, corregir o ver su código.
          </p>
          <GrillaStock variantes={ficha.variantes} onTocar={setVariante} marcada={marcada} />
        </section>

        <div className="botonera seccion">
          {puede('ajustar_stock') && (
            <button type="button" className="btn" onClick={() => setHoja('cargar')}>
              <IconoCaja /> Cargar mercadería
            </button>
          )}
          <Link className="btn" to={`/c/${slug}/etiquetas?modelo=${ficha.id}`}>
            <IconoEtiqueta /> Etiquetas
          </Link>
          {puede('editar_productos') && (
            <button type="button" className="btn" onClick={duplicar}>
              <IconoCopiar /> Duplicar
            </button>
          )}
          <button type="button" className="btn" onClick={() => setHoja('historial')}>
            <IconoHistorial /> Movimientos
          </button>
        </div>

        {(grupos.size > 0 || ficha.costo !== undefined || ficha.notas) && (
          <section className="seccion tarjeta">
            <h2 style={{ marginBottom: 10 }}>Detalles</h2>
            <dl className="datos">
              {[...grupos].map(([c, ops]) => (
                <div key={c} style={{ display: 'contents' }}>
                  <dt>{c}</dt>
                  <dd>{ops.join(', ')}</dd>
                </div>
              ))}
              {ficha.costo !== undefined && (
                <>
                  <dt>Costo</dt>
                  <dd className="num">{ficha.costo === null ? '—' : plata(ficha.costo)}</dd>
                </>
              )}
              {ficha.notas && (
                <>
                  <dt>Notas</dt>
                  <dd>{ficha.notas}</dd>
                </>
              )}
            </dl>
          </section>
        )}
      </main>

      {variante && (
        <HojaVariante
          v={variante}
          titulo={`${variante.codigo} · ${detalle(variante)}`}
          puedeAjustar={puede('ajustar_stock')}
          puedeVender={puede('vender')}
          onVender={() => agregarAVenta(variante)}
          onCerrar={() => setVariante(null)}
          onCambio={async (msg) => {
            setVariante(null);
            await cargar();
            avisar(msg);
          }}
          slug={slug}
          modeloId={ficha.id}
        />
      )}
      {hoja === 'cargar' && (
        <HojaCargar
          ficha={ficha}
          onCerrar={() => setHoja(null)}
          onListo={(nueva, n) => {
            setFicha(nueva);
            setHoja(null);
            avisar(`Se cargaron ${n} ${n === 1 ? 'prenda' : 'prendas'}`);
          }}
        />
      )}
      {hoja === 'historial' && <HojaHistorial modeloId={ficha.id} onCerrar={() => setHoja(null)} />}
      {tostada}
    </>
  );
}

function HojaVariante({ v, titulo, puedeAjustar, puedeVender, onVender, onCerrar, onCambio, slug, modeloId }) {
  const [stockNuevo, setStockNuevo] = useState(v.stock);
  const [nota, setNota] = useState('');
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const ajustar = async () => {
    setGuardando(true);
    setError(null);
    try {
      await api('/stock/movimientos', { metodo: 'POST', datos: { varianteId: v.id, tipo: 'ajuste', stockNuevo, nota } });
      onCambio(`Stock de ${v.codigo}: ${stockNuevo}`);
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };

  return (
    <Hoja titulo={titulo} onCerrar={onCerrar} bloqueada={guardando}>
      <p style={{ marginTop: 0 }}>
        <BadgeStock stock={v.stock} />
      </p>
      {puedeVender && (
        <button type="button" className="btn btn--primario btn--ancho btn--grande" disabled={v.stock <= 0} onClick={onVender}>
          <IconoCarrito /> {v.stock > 0 ? 'Agregar a la venta' : 'Sin stock para vender'}
        </button>
      )}
      <Link className="btn btn--ancho" style={{ marginTop: 8 }} to={`/c/${slug}/etiquetas?modelo=${modeloId}&variante=${v.id}`}>
        <IconoEtiqueta /> Imprimir etiqueta de {v.codigo}
      </Link>
      {puedeAjustar && (
        <div className="tarjeta" style={{ marginTop: 16 }}>
          <h3 style={{ fontSize: '0.95rem', marginBottom: 4 }}>Corregir stock</h3>
          <p className="muy-tenue" style={{ marginTop: 0 }}>
            Poné cuántas hay realmente. Queda registrado como ajuste.
          </p>
          <Paso valor={stockNuevo} onCambiar={setStockNuevo} etiqueta="Stock real" />
          <input className="input" style={{ marginTop: 8 }} placeholder="Motivo (opcional)" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={200} />
          <Aviso>{error}</Aviso>
          <button type="button" className="btn btn--ancho" style={{ marginTop: 8 }} disabled={guardando || stockNuevo === v.stock} onClick={ajustar}>
            {guardando ? 'Guardando…' : 'Guardar stock'}
          </button>
        </div>
      )}
    </Hoja>
  );
}

function HojaCargar({ ficha, onCerrar, onListo }) {
  const cat = useCatalogo();
  const [valor, setValor] = useState(() => ({
    v1: [...new Set(ficha.variantes.map((v) => v.valor1?.id).filter(Boolean))],
    v2: [...new Set(ficha.variantes.map((v) => v.valor2?.id).filter(Boolean))],
    cantidades: {},
  }));
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const pedido = grillaAPedido(valor, cat);
  const total = pedido.reduce((s, c) => s + c.cantidad, 0);

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    try {
      const nueva = await api(`/modelos/${ficha.id}/stock`, { metodo: 'POST', datos: { cantidades: pedido } });
      onListo(nueva, total);
    } catch (e) {
      setError(e.message);
      setGuardando(false);
    }
  };

  return (
    <Hoja titulo="Cargar mercadería" onCerrar={onCerrar} bloqueada={guardando}>
      <p className="muy-tenue" style={{ marginTop: 0 }}>
        Escribí cuántas prendas nuevas entraron. Se suman al stock.
      </p>
      <GrillaCarga valor={valor} onCambiar={setValor} />
      <Aviso>{error}</Aviso>
      <button type="button" className="btn btn--primario btn--ancho btn--grande" style={{ marginTop: 12 }} disabled={guardando || total === 0} onClick={guardar}>
        {guardando ? 'Guardando…' : total ? `Sumar ${total} al stock` : 'Sumar al stock'}
      </button>
    </Hoja>
  );
}

function HojaHistorial({ modeloId, onCerrar }) {
  const [lista, setLista] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api(`/modelos/${modeloId}/movimientos`).then(setLista).catch((e) => setError(e.message));
  }, [modeloId]);
  return (
    <Hoja titulo="Movimientos de stock" onCerrar={onCerrar}>
      <Aviso>{error}</Aviso>
      {!lista && !error && <div className="cargando">Cargando…</div>}
      {lista && lista.length === 0 && <p className="tenue">Todavía no hay movimientos.</p>}
      {lista && (
        <ul className="lista">
          {lista.map((m) => (
            <li key={m.id}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <strong>{TIPOS_MOVIMIENTO[m.tipo]}</strong> <span className="codigo tenue">{m.codigo}</span>
                <div className="muy-tenue">
                  {fechaHora(m.fecha)}
                  {m.usuario ? ` · ${m.usuario}` : ''}
                  {m.nota ? ` · ${m.nota}` : ''}
                </div>
              </div>
              <div style={{ textAlign: 'right' }} className="num">
                <strong style={{ color: m.cantidad < 0 ? 'var(--error)' : 'var(--ok)' }}>{m.cantidad > 0 ? `+${m.cantidad}` : m.cantidad}</strong>
                <div className="muy-tenue">quedan {m.stockResultante}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Hoja>
  );
}
