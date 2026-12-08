import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { fechaHora, fechaISO, plata } from '../lib/formato';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, EstadoVacio } from '../components/Comunes';
import { IconoBuscar, IconoCerrar, IconoPercha } from '../components/Iconos';

/**
 * Productos y stock: lo que más se vende y cuánto queda de cada cosa, a un toque.
 * Aparte de Estadísticas para tener a mano lo que se mira todos los días.
 */
const RANGOS = [
  ['7', 'Últimos 7 días', 7],
  ['30', 'Últimos 30 días', 30],
  ['90', '3 meses', 90],
  ['365', 'Último año', 365],
];

const desdeHace = (dias) => {
  const d = new Date();
  d.setDate(d.getDate() - (dias - 1));
  return fechaISO(d);
};

export default function ProductosStock() {
  const { slug } = useParams();
  const { puede } = useSesion();
  const veVentas = puede('ver_estadisticas');
  const [params, setParams] = useSearchParams();
  const vista = params.get('ver') === 'stock' || !veVentas ? 'stock' : 'vendidos';
  const cambiar = (v) => setParams(v === 'vendidos' ? {} : { ver: v }, { replace: true });
  return (
    <>
      <Barra titulo="Productos y stock" atras={`/panel`} />
      <main className="contenido" style={{ paddingTop: 12 }}>
        {veVentas && (
          <div className="secciones" role="tablist">
            <button type="button" role="tab" aria-selected={vista === 'vendidos'} className="secciones__item" onClick={() => cambiar('vendidos')}>Más vendidos</button>
            <button type="button" role="tab" aria-selected={vista === 'stock'} className="secciones__item" onClick={() => cambiar('stock')}>Stock</button>
          </div>
        )}
        {vista === 'vendidos' ? <MasVendidos slug={slug} /> : <StockBuscable slug={slug} verCostos={puede('ver_costos')} />}
      </main>
    </>
  );
}

function MasVendidos({ slug }) {
  const [rango, setRango] = useState('30');
  const [medir, setMedir] = useState('unidades');
  const [datos, setDatos] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let vigente = true;
    const dias = RANGOS.find(([k]) => k === rango)[2];
    setError(null);
    api('/estadisticas', { query: { desde: desdeHace(dias), hasta: fechaISO() } })
      .then((d) => vigente && setDatos(d))
      .catch((e) => vigente && setError(e.message));
    return () => { vigente = false; };
  }, [rango]);

  const valor = (f) => Math.max(0, medir === 'unidades' ? f.unidades : f.monto);
  const top = useMemo(() => (datos ? [...datos.top].sort((a, b) => valor(b) - valor(a)) : []), [datos, medir]); // eslint-disable-line react-hooks/exhaustive-deps
  const max = Math.max(...top.map(valor), 1);
  return (
    <>
      <div className="chips chips--fila" style={{ marginTop: 12 }}>
        {RANGOS.map(([k, t]) => <Chip key={k} activo={rango === k} onClick={() => setRango(k)}>{t}</Chip>)}
      </div>
      <div className="segmentado" style={{ marginTop: 10 }} role="group" aria-label="Medir">
        <button type="button" aria-pressed={medir === 'unidades'} onClick={() => setMedir('unidades')}>Por prendas</button>
        <button type="button" aria-pressed={medir === 'monto'} onClick={() => setMedir('monto')}>Por plata</button>
      </div>
      <Aviso>{error}</Aviso>
      {!datos && !error && <div className="cargando">Calculando…</div>}
      {datos && top.length === 0 && <EstadoVacio icono={<IconoPercha />} titulo="No hubo ventas en este período">Probá con un período más largo.</EstadoVacio>}
      {datos && top.length > 0 && (
        <ol className="ranking">
          {top.map((f, n) => (
            <li key={f.id}>
              <Link to={`/panel/m/${f.id}`} className="ranking__fila">
                <span className={`ranking__puesto${n < 3 ? ' ranking__puesto--top' : ''}`}>{n + 1}</span>
                <span className="ranking__cuerpo">
                  <span className="ranking__nombre">{f.nombre}</span>
                  <span className="ranking__barra"><span style={{ width: `${(valor(f) / max) * 100}%` }} /></span>
                </span>
                <span className="ranking__valor num">
                  <strong>{medir === 'unidades' ? `${f.unidades} u.` : plata(f.monto)}</strong>
                  <small>{medir === 'unidades' ? plata(f.monto) : `${f.unidades} u.`}</small>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

const nivel = (n) => (n <= 0 ? 'sin' : n <= 3 ? 'poco' : 'ok');

function StockBuscable({ slug, verCostos }) {
  const [resumen, setResumen] = useState(null);
  const [texto, setTexto] = useState('');
  const [q, setQ] = useState('');
  const [filtro, setFiltro] = useState('todos');
  const [lista, setLista] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api('/estadisticas/stock').then(setResumen).catch(() => {});
  }, []);
  useEffect(() => {
    const t = setTimeout(() => setQ(texto.trim()), 250);
    return () => clearTimeout(t);
  }, [texto]);
  useEffect(() => {
    let vigente = true;
    api('/modelos', { query: { q, conStock: '0', limite: 200 } })
      .then((r) => vigente && setLista(r))
      .catch((e) => vigente && setError(e.message));
    return () => { vigente = false; };
  }, [q]);

  const filas = (lista?.resultados || [])
    .filter((m) => filtro === 'todos' || (filtro === 'poco' && nivel(m.stockTotal) === 'poco') || (filtro === 'sin' && nivel(m.stockTotal) === 'sin'))
    .sort((a, b) => a.stockTotal - b.stockTotal || b.numero - a.numero);
  const cuenta = (k) => (lista?.resultados || []).filter((m) => nivel(m.stockTotal) === k).length;

  return (
    <>
      {resumen && (
        <div className="cifras" style={{ marginTop: 12 }}>
          <div className="cifra"><div className="cifra__valor">{Number(resumen.unidades).toLocaleString('es-AR')}</div><div className="cifra__nombre">prendas en {resumen.modelos} productos</div></div>
          <div className="cifra"><div className="cifra__valor">{plata(resumen.valorVenta)}</div><div className="cifra__nombre">valen a precio de venta</div></div>
          {verCostos && resumen.valorCosto !== null && <div className="cifra"><div className="cifra__valor">{plata(resumen.valorCosto)}</div><div className="cifra__nombre">a costo</div></div>}
          <div className="cifra"><div className="cifra__valor">{resumen.reponer.length}</div><div className="cifra__nombre">para reponer ya</div></div>
        </div>
      )}
      <form className="buscador" style={{ marginTop: 14 }} onSubmit={(e) => e.preventDefault()}>
        <IconoBuscar />
        <input className="input" type="search" placeholder="Buscar producto, código o tipo" aria-label="Buscar en el stock" value={texto} onChange={(e) => setTexto(e.target.value)} />
        {texto && (
          <button type="button" className="icono-btn" aria-label="Borrar búsqueda" onClick={() => setTexto('')}>
            <IconoCerrar />
          </button>
        )}
      </form>
      <div className="chips chips--fila" style={{ marginTop: 10 }}>
        <Chip activo={filtro === 'todos'} onClick={() => setFiltro('todos')}>Todos</Chip>
        <Chip activo={filtro === 'poco'} onClick={() => setFiltro('poco')}>Poco stock · {cuenta('poco')}</Chip>
        <Chip activo={filtro === 'sin'} onClick={() => setFiltro('sin')}>Sin stock · {cuenta('sin')}</Chip>
      </div>
      <Aviso>{error}</Aviso>
      {!lista && !error && <div className="cargando">Cargando…</div>}
      {lista && filas.length === 0 && <EstadoVacio icono={<IconoBuscar />} titulo="No hay productos así">Probá con otra búsqueda o cambiá el filtro.</EstadoVacio>}
      {filas.length > 0 && (
        <ul className="stock-lista">
          {filas.map((m) => (
            <li key={m.id}>
              <Link to={`/panel/m/${m.id}`} className="stock-fila">
                <span className="stock-fila__foto">{m.foto ? <img src={m.foto} alt="" loading="lazy" /> : <IconoPercha />}</span>
                <span className="stock-fila__texto">
                  <span className="stock-fila__nombre">{m.nombre}</span>
                  <span className="muy-tenue"><span className="codigo">{m.codigoBase}</span>{m.tipo ? ` · ${m.tipo}` : ''}{m.ubicacion ? ` · ${m.ubicacion}` : ''}</span>
                </span>
                <span className={`stock-fila__cant stock-fila__cant--${nivel(m.stockTotal)}`}>
                  <strong className="num">{m.stockTotal}</strong>
                  <small>{nivel(m.stockTotal) === 'sin' ? 'sin stock' : nivel(m.stockTotal) === 'poco' ? 'poco' : 'en stock'}</small>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {lista && lista.total > lista.resultados.length && <p className="muy-tenue" style={{ textAlign: 'center' }}>Mostrando {lista.resultados.length} de {lista.total}. Buscá para acotar.</p>}
      {resumen && resumen.sinMovimiento.length > 0 && !q && filtro === 'todos' && (
        <section className="seccion">
          <h2 className="rotulo-seccion">No se venden hace 60 días</h2>
          <ul className="stock-lista">
            {resumen.sinMovimiento.slice(0, 8).map((m) => (
              <li key={m.id}>
                <Link to={`/panel/m/${m.id}`} className="stock-fila">
                  <span className="stock-fila__texto">
                    <span className="stock-fila__nombre">{m.nombre}</span>
                    <span className="muy-tenue">{m.ultimaVenta ? `Última venta ${fechaHora(m.ultimaVenta)}` : 'Nunca se vendió'}</span>
                  </span>
                  <span className="stock-fila__cant stock-fila__cant--ok"><strong className="num">{m.stock}</strong><small>en stock</small></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
