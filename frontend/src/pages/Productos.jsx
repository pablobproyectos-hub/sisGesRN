import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { useCatalogo, useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, Hoja } from '../components/Comunes';
import Escaner, { codigoDesdeQr } from '../components/Escaner';
import ResumenHoy from '../components/ResumenHoy';
import { IconoBuscar, IconoCarrito, IconoCerrar, IconoEtiqueta, IconoFiltro, IconoMas, IconoQr } from '../components/Iconos';

/**
 * Inicio: buscador (por código o texto) + filtros combinables con cantidad
 * de resultados por opción. Los filtros viven en la URL, así "atrás" desde
 * una ficha vuelve a la misma búsqueda.
 */
const CLAVES_LISTA = ['tipos', 'v1', 'v2', 'opciones'];

function leerFiltros(params) {
  const f = { q: params.get('q') || '', conStock: params.get('conStock') !== '0' };
  for (const k of CLAVES_LISTA) f[k] = (params.get(k) || '').split(',').filter(Boolean).map(Number);
  return f;
}

export default function Productos() {
  const { slug } = useParams();
  const cat = useCatalogo();
  const { puede } = useSesion();
  const [precios, setPrecios] = useState(false);
  const [params, setParams] = useSearchParams();
  const filtros = useMemo(() => leerFiltros(params), [params]);
  const [texto, setTexto] = useState(filtros.q);
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  const [verFiltros, setVerFiltros] = useState(false);
  const [escanear, setEscanear] = useState(false);
  const pedido = useRef(0);

  const cambiar = (cambios) => {
    const nuevos = new URLSearchParams(params);
    for (const [k, v] of Object.entries(cambios)) {
      const valor = Array.isArray(v) ? v.join(',') : v;
      if (valor === '' || valor === null || valor === undefined) nuevos.delete(k);
      else nuevos.set(k, valor);
    }
    setParams(nuevos, { replace: true });
  };

  // Escribir en el buscador espera un momento antes de buscar.
  useEffect(() => {
    const t = setTimeout(() => texto !== filtros.q && cambiar({ q: texto.trim() }), 300);
    return () => clearTimeout(t);
  }, [texto]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const n = ++pedido.current;
    setError(null);
    api('/modelos', { query: { ...filtros, conStock: filtros.conStock ? undefined : '0' } })
      .then((r) => n === pedido.current && setDatos(r))
      .catch((e) => n === pedido.current && setError(e.message));
  }, [filtros]);

  const alternar = (clave, id) => {
    const lista = filtros[clave];
    cambiar({ [clave]: lista.includes(id) ? lista.filter((x) => x !== id) : [...lista, id] });
  };

  const cantidadFiltros = CLAVES_LISTA.reduce((s, k) => s + filtros[k].length, 0) + (filtros.conStock ? 0 : 1);
  const buscando = Boolean(filtros.q) || cantidadFiltros > 0;
  const limpiar = () => {
    setTexto('');
    setParams(new URLSearchParams(), { replace: true });
  };

  // Una búsqueda por código exacto con un solo resultado va directo a la ficha.
  const irPorCodigo = async (codigo) => {
    setEscanear(false);
    setTexto(codigo);
    cambiar({ q: codigo });
  };

  if (!cat) return null;
  const a1 = cat.atributo(1);
  const a2 = cat.atributo(2);
  const conteos = datos?.conteos;

  const filtroRapido = (clave, valores, conMuestra) =>
    valores
      .filter((v) => v.activo !== false)
      .map((v) => {
        const cuenta = conteos?.[clave]?.[v.id] || 0;
        const activo = filtros[clave].includes(v.id);
        return (
          <Chip key={v.id} activo={activo} cuenta={cuenta} disabled={!activo && cuenta === 0} onClick={() => alternar(clave, v.id)} muestra={conMuestra ? v.colorHex : undefined}>
            {v.nombre}
          </Chip>
        );
      });

  return (
    <>
      <Barra titulo="Productos" />
      <main className="contenido">
        <form
          className="buscador"
          role="search"
          style={{ marginTop: 14 }}
          onSubmit={(e) => {
            e.preventDefault();
            cambiar({ q: texto.trim() });
            document.activeElement?.blur();
          }}
        >
          <IconoBuscar />
          <input
            className="input"
            type="search"
            enterKeyHint="search"
            placeholder="Código o nombre (ej. 147MN, remera)"
            aria-label="Buscar productos"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          {texto ? (
            <button type="button" className="icono-btn" aria-label="Borrar búsqueda" onClick={() => { setTexto(''); cambiar({ q: '' }); }}>
              <IconoCerrar />
            </button>
          ) : (
            <button type="button" className="icono-btn" aria-label="Escanear QR" onClick={() => setEscanear(true)}>
              <IconoQr />
            </button>
          )}
        </form>

        {!buscando && <ResumenHoy slug={slug} />}
        {!buscando && (
          <div className="accesos" style={{ marginTop: 12 }}>
            <Link className="acceso acceso--principal" to={`/c/${slug}/vender`}>
              <IconoCarrito /> Vender
            </Link>
            <Link className="acceso" to={`/c/${slug}/nuevo`}>
              <IconoMas /> Cargar producto
            </Link>
            <Link className="acceso" to={`/c/${slug}/etiquetas`}>
              <IconoEtiqueta /> Etiquetas
            </Link>
          </div>
        )}

        {/* Filtros rápidos: tipo y talle a la vista; el resto en la hoja */}
        <div className="chips chips--fila" style={{ marginTop: 14 }}>
          <Chip activo={cantidadFiltros > 0} onClick={() => setVerFiltros(true)}>
            <IconoFiltro /> Filtros{cantidadFiltros > 0 ? ` · ${cantidadFiltros}` : ''}
          </Chip>
          {filtroRapido('tipos', cat.tipos.filter((t) => t.activo))}
        </div>
        {a1 && (
          <div className="chips chips--fila" style={{ marginTop: 8 }}>
            {filtroRapido('v1', a1.valores)}
            {a2 && filtroRapido('v2', a2.valores, true)}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '16px 0 10px' }}>
          <span className="tenue" aria-live="polite">
            {datos ? `${datos.total} ${datos.total === 1 ? 'modelo' : 'modelos'}${filtros.conStock ? ' con stock' : ''}` : ' '}
          </span>
          {buscando && (
            <button type="button" className="btn btn--chico" onClick={limpiar}>
              Limpiar
            </button>
          )}
        </div>
        {buscando && puede('cambiar_precios') && datos?.total > 0 && (
          <button type="button" className="btn btn--chico" style={{ marginBottom: 12 }} onClick={() => setPrecios(true)}>
            Cambiar el precio de {datos.total === 1 ? 'este' : `estos ${datos.total}`}
          </button>
        )}

        <Aviso>{error}</Aviso>
        {datos && datos.total === 0 && (
          <div className="vacio">
            <p>No hay productos con esa búsqueda.</p>
            {filtros.conStock && (
              <button type="button" className="btn" onClick={() => cambiar({ conStock: '0' })}>
                Incluir los que no tienen stock
              </button>
            )}
          </div>
        )}

        <div className="grilla-productos">
          {datos?.resultados.map((m) => (
            <Link key={m.id} className="producto" to={`/c/${slug}/m/${m.id}${m.varianteBuscada ? `?v=${m.varianteBuscada.id}` : ''}`}>
              <div className="producto__foto">
                {m.foto && <img src={m.foto} alt="" loading="lazy" />}
                <span className="etiqueta-codigo codigo">{m.varianteBuscada ? m.varianteBuscada.codigo : m.codigoBase}</span>
              </div>
              <div className="producto__cuerpo">
                <span className="producto__nombre">{m.nombre}</span>
                <span className="producto__precio num">{plata(m.precio)}</span>
                <span className="muy-tenue">
                  {m.varianteBuscada
                    ? `${m.varianteBuscada.stock} de este código`
                    : filtros.v1.length || filtros.v2.length
                      ? `${m.stockFiltro} en lo filtrado · ${m.stockTotal} total`
                      : `${m.stockTotal} en stock`}
                  {m.ubicacion ? ` · ${m.ubicacion}` : ''}
                </span>
              </div>
            </Link>
          ))}
        </div>
      </main>

      {verFiltros && (
        <Hoja titulo="Filtros" onCerrar={() => setVerFiltros(false)}>
          <GrupoFiltro titulo="Tipo">{filtroRapido('tipos', cat.tipos.filter((t) => t.activo))}</GrupoFiltro>
          {a1 && <GrupoFiltro titulo={a1.nombre}>{filtroRapido('v1', a1.valores)}</GrupoFiltro>}
          {a2 && <GrupoFiltro titulo={a2.nombre}>{filtroRapido('v2', a2.valores, true)}</GrupoFiltro>}
          {cat.caracteristicas
            .filter((c) => c.activo && c.opciones.length)
            .map((c) => (
              <GrupoFiltro key={c.id} titulo={c.nombre} ayuda={c.multiple ? 'Muestra lo que tenga todas las elegidas' : null}>
                {filtroRapido('opciones', c.opciones)}
              </GrupoFiltro>
            ))}
          <GrupoFiltro titulo="Stock">
            <Chip activo={!filtros.conStock} onClick={() => cambiar({ conStock: filtros.conStock ? '0' : '' })}>
              Incluir sin stock
            </Chip>
          </GrupoFiltro>
          <div className="botonera" style={{ marginTop: 18 }}>
            <button type="button" className="btn" onClick={limpiar}>
              Limpiar todo
            </button>
            <button type="button" className="btn btn--primario" onClick={() => setVerFiltros(false)}>
              Ver {datos ? datos.total : ''} {datos?.total === 1 ? 'modelo' : 'modelos'}
            </button>
          </div>
        </Hoja>
      )}
      {precios && (
        <HojaPrecios
          filtros={filtros}
          total={datos?.total || 0}
          onCerrar={() => setPrecios(false)}
          onListo={() => {
            setPrecios(false);
            cambiar({});
            setDatos(null);
            api('/modelos', { query: { ...filtros, conStock: filtros.conStock ? undefined : '0' } }).then(setDatos);
          }}
        />
      )}
      {escanear && <Escaner onLeer={(t) => irPorCodigo(codigoDesdeQr(t))} onCerrar={() => setEscanear(false)} />}
    </>
  );
}

function GrupoFiltro({ titulo, ayuda, children }) {
  return (
    <section style={{ marginBottom: 16 }}>
      <h3 style={{ fontSize: '0.9rem', marginBottom: 8 }}>
        {titulo} {ayuda && <span className="muy-tenue">· {ayuda}</span>}
      </h3>
      <div className="chips">{children}</div>
    </section>
  );
}

const MODOS = [
  ['subir', 'Subir %'],
  ['bajar', 'Bajar %'],
  ['monto', 'Sumar o restar $'],
  ['fijo', 'Poner un precio'],
];
const REDONDEOS = [0, 100, 500, 1000];

/** Cambio de precio a todos los productos de la búsqueda actual. */
function HojaPrecios({ filtros, total, onCerrar, onListo }) {
  const [modo, setModo] = useState('subir');
  const [valor, setValor] = useState('');
  const [redondeo, setRedondeo] = useState(100);
  const [vista, setVista] = useState(null);
  const [error, setError] = useState(null);
  const [trabajando, setTrabajando] = useState(false);

  const pedido = async (confirmar) => {
    setTrabajando(true);
    setError(null);
    try {
      const lista = await api('/modelos', { query: { ...filtros, conStock: filtros.conStock ? undefined : '0', limite: 200 } });
      const n = Number(valor);
      const datos = {
        ids: lista.resultados.map((m) => m.id),
        modo: modo === 'subir' || modo === 'bajar' ? 'porcentaje' : modo,
        valor: modo === 'bajar' ? -n : n,
        redondeo,
        confirmar,
      };
      const r = await api('/modelos/precios', { metodo: 'POST', datos });
      if (confirmar) onListo(r);
      else setVista(r);
    } catch (e) {
      setError(e.message);
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <Hoja titulo={`Cambiar precio de ${total} ${total === 1 ? 'producto' : 'productos'}`} onCerrar={onCerrar} bloqueada={trabajando}>
      {total > 200 && <Aviso tipo="info">Se cambian los primeros 200. Filtrá más para hacerlo por partes.</Aviso>}
      <div className="chips">
        {MODOS.map(([k, t]) => (
          <Chip key={k} activo={modo === k} onClick={() => { setModo(k); setVista(null); }}>
            {t}
          </Chip>
        ))}
      </div>
      <label className="campo" style={{ marginTop: 12 }}>
        <span>{modo === 'subir' || modo === 'bajar' ? 'Porcentaje' : modo === 'monto' ? 'Monto (negativo para bajar)' : 'Precio nuevo para todos'}</span>
        <input className="input input--precio num" type="number" inputMode="decimal" value={valor} onChange={(e) => { setValor(e.target.value); setVista(null); }} placeholder={modo === 'subir' || modo === 'bajar' ? '10' : '$ 0'} />
      </label>
      <div className="etiqueta-campo">Redondear a</div>
      <div className="chips">
        {REDONDEOS.map((r) => (
          <Chip key={r} activo={redondeo === r} onClick={() => { setRedondeo(r); setVista(null); }}>
            {r === 0 ? 'Sin redondear' : `$ ${r.toLocaleString('es-AR')}`}
          </Chip>
        ))}
      </div>
      <Aviso>{error}</Aviso>
      {!vista && (
        <button type="button" className="btn btn--primario btn--ancho btn--grande" style={{ marginTop: 16 }} disabled={!valor || trabajando} onClick={() => pedido(false)}>
          {trabajando ? 'Calculando…' : 'Ver cómo quedan'}
        </button>
      )}
      {vista && (
        <>
          <ul className="lista" style={{ marginTop: 12, maxHeight: 280, overflowY: 'auto' }}>
            {vista.cambios.map((c) => (
              <li key={c.id}>
                <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.nombre}</span>
                <span className="num muy-tenue" style={{ textDecoration: 'line-through' }}>{plata(c.anterior)}</span>
                <strong className="num">{plata(c.nuevo)}</strong>
              </li>
            ))}
          </ul>
          <p className="muy-tenue">Queda guardado el historial de precios de cada producto. Las etiquetas impresas con precio hay que reimprimirlas.</p>
          <button type="button" className="btn btn--acento btn--ancho btn--grande" disabled={trabajando || vista.cambiados === 0} onClick={() => pedido(true)}>
            {trabajando ? 'Aplicando…' : `Aplicar a ${vista.cambiados} ${vista.cambiados === 1 ? 'producto' : 'productos'}`}
          </button>
        </>
      )}
    </Hoja>
  );
}
