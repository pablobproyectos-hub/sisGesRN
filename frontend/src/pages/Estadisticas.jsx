import { useEffect, useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../lib/api';
import { fechaCorta, fechaHora, fechaISO, plata, plural } from '../lib/formato';
import { useCatalogo } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, Hoja } from '../components/Comunes';

/**
 * Estadísticas: ventas, productos, stock y cierres, con gráficos que se tocan.
 * Los gráficos usan Recharts (la misma librería que Fortius). Esta pantalla se
 * carga aparte (React.lazy en App.jsx), así el resto de la app no la descarga.
 */

// Colores del tema (ver :root en estilos.css), en hex porque Recharts pinta SVG.
const C = {
  acento: '#0a0a0a',
  acentoSuave: '#c4c4c2',
  tinta: '#0a0a0a',
  tinta3: '#767676',
  borde: '#c4c4c2',
  ok: '#0a0a0a',
  error: '#0a0a0a',
};
// Sin color: las series se distinguen con tramas (ids de <Patrones/>; las mismas tramas están en CSS como .patron-N).
const NPAT = 7;
const PALETA = Array.from({ length: NPAT }, (_, i) => `url(#patron-${i})`);
function Patrones() {
  const l = (id, d, extra) => (
    <pattern key={id} id={`patron-${id}`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform={extra}>
      <rect width="6" height="6" fill="#fff" />
      {d}
    </pattern>
  );
  return (
    <>
      <pattern id="patron-0" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#0a0a0a" /></pattern>
      {l(1, <line x1="0" y1="0" x2="0" y2="6" stroke="#0a0a0a" strokeWidth="2.2" />, 'rotate(45)')}
      {l(2, <circle cx="3" cy="3" r="1.4" fill="#0a0a0a" />)}
      {l(3, <line x1="0" y1="0" x2="0" y2="6" stroke="#0a0a0a" strokeWidth="2.2" />, 'rotate(-45)')}
      {l(4, <line x1="0" y1="3" x2="6" y2="3" stroke="#0a0a0a" strokeWidth="1.6" />)}
      {l(5, <path d="M0 0H6V6H0Z" fill="#9a9a9a" />)}
      {l(6, <path d="M0 3H6M3 0V6" stroke="#0a0a0a" strokeWidth="1" />)}
    </>
  );
}
const compacto = new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 });
const ejes = { tick: { fill: C.tinta3, fontSize: 11 }, axisLine: false, tickLine: false };

const DIAS_CORTO = ['', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const DIAS_LARGO = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados', 'domingos'];

/* ---------- Fechas y períodos ---------- */

const desdeISO = (iso) => new Date(`${iso}T12:00:00`);
const sumarDias = (iso, n) => {
  const d = desdeISO(iso);
  d.setDate(d.getDate() + n);
  return fechaISO(d);
};
const menor = (a, b) => (a < b ? a : b);
const diasEntre = (a, b) => Math.round((desdeISO(b) - desdeISO(a)) / 86400000) + 1;
const mayuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

function periodoDe(modo, base = fechaISO()) {
  const hoy = fechaISO();
  const d = desdeISO(base);
  if (modo === 'dia') return { modo, desde: base, hasta: base };
  if (modo === 'semana') {
    const desde = sumarDias(base, -((d.getDay() || 7) - 1));
    return { modo, desde, hasta: menor(sumarDias(desde, 6), hoy) };
  }
  if (modo === 'mes') {
    const desde = fechaISO(new Date(d.getFullYear(), d.getMonth(), 1));
    return { modo, desde, hasta: menor(fechaISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)), hoy) };
  }
  if (modo === 'anio') return { modo, desde: `${d.getFullYear()}-01-01`, hasta: menor(`${d.getFullYear()}-12-31`, hoy) };
  return { modo: 'libre', desde: sumarDias(hoy, -29), hasta: hoy };
}

/** Mueve el período uno para atrás (-1) o para adelante (+1). */
function mover(p, dir) {
  if (p.modo === 'dia') return periodoDe('dia', sumarDias(p.desde, dir));
  if (p.modo === 'semana') return periodoDe('semana', sumarDias(p.desde, 7 * dir));
  if (p.modo === 'mes') {
    const d = desdeISO(p.desde);
    return periodoDe('mes', fechaISO(new Date(d.getFullYear(), d.getMonth() + dir, 1)));
  }
  if (p.modo === 'anio') return periodoDe('anio', `${desdeISO(p.desde).getFullYear() + dir}-01-01`);
  const largo = diasEntre(p.desde, p.hasta);
  const desde = sumarDias(p.desde, dir * largo);
  return { modo: 'libre', desde, hasta: menor(sumarDias(desde, largo - 1), fechaISO()) };
}

function nombrePeriodo(p) {
  const hoy = fechaISO();
  const d = desdeISO(p.desde);
  if (p.modo === 'dia') {
    if (p.desde === hoy) return 'Hoy';
    if (p.desde === sumarDias(hoy, -1)) return 'Ayer';
    return mayuscula(d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }));
  }
  if (p.modo === 'semana') return `Semana del ${fechaCorta(p.desde)} al ${fechaCorta(sumarDias(p.desde, 6))}`;
  if (p.modo === 'mes') return mayuscula(d.toLocaleDateString('es-AR', { month: 'long', year: 'numeric' }));
  if (p.modo === 'anio') return `Año ${d.getFullYear()}`;
  return `${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}`;
}

/** Con qué período se compara: lo mismo de la vez anterior (mismos días del mes pasado, etc.). */
function comparacionDe(p) {
  const corrido = (iso, cambio) => {
    const d = desdeISO(iso);
    const dia = d.getDate();
    const otra = new Date(d.getFullYear() + (cambio.anios || 0), d.getMonth() + (cambio.meses || 0), 1);
    const ultimo = new Date(otra.getFullYear(), otra.getMonth() + 1, 0).getDate();
    return fechaISO(new Date(otra.getFullYear(), otra.getMonth(), Math.min(dia, ultimo)));
  };
  if (p.modo === 'dia') return { desde: sumarDias(p.desde, -7), hasta: sumarDias(p.hasta, -7), texto: 'el mismo día de la semana pasada' };
  if (p.modo === 'semana') return { desde: sumarDias(p.desde, -7), hasta: sumarDias(p.hasta, -7), texto: 'los mismos días de la semana pasada' };
  if (p.modo === 'mes') return { desde: corrido(p.desde, { meses: -1 }), hasta: corrido(p.hasta, { meses: -1 }), texto: 'los mismos días del mes pasado' };
  if (p.modo === 'anio') return { desde: corrido(p.desde, { anios: -1 }), hasta: corrido(p.hasta, { anios: -1 }), texto: 'el mismo período del año pasado' };
  return { desde: null, hasta: null, texto: 'los días justo anteriores' };
}

const ATAJOS = [
  ['dia', 'Hoy'],
  ['semana', 'Semana'],
  ['mes', 'Mes'],
  ['anio', 'Año'],
  ['libre', 'Últimos 30 días'],
];

const PESTANIAS = [
  ['resumen', 'Ventas'],
  ['productos', 'Productos'],
  ['stock', 'Stock'],
  ['cierres', 'Cierres'],
];

/* ---------- Pantalla ---------- */

export default function Estadisticas() {
  const { slug } = useParams();
  const cat = useCatalogo();
  const [params, setParams] = useSearchParams();
  const ver = PESTANIAS.some(([k]) => k === params.get('ver')) ? params.get('ver') : 'resumen';
  const [periodo, setPeriodo] = useState(() => periodoDe('mes'));
  const [elegirFechas, setElegirFechas] = useState(false);
  const [datos, setDatos] = useState(null);
  const [stock, setStock] = useState(null);
  const [cierres, setCierres] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    let vigente = true;
    setError(null);
    const comp = comparacionDe(periodo);
    const query = { desde: periodo.desde, hasta: periodo.hasta, ...(comp.desde ? { compararDesde: comp.desde, compararHasta: comp.hasta } : {}) };
    api('/estadisticas', { query })
      .then((d) => vigente && setDatos(d))
      .catch((e) => vigente && setError(e.message));
    return () => {
      vigente = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo.desde, periodo.hasta, periodo.modo]);
  useEffect(() => {
    api('/estadisticas/stock').then(setStock).catch(() => {});
    api('/cierres').then(setCierres).catch(() => {});
  }, []);

  const hoy = fechaISO();
  const cambiarPestania = (k) => setParams(k === 'resumen' ? {} : { ver: k }, { replace: true });
  const atajoActivo = !elegirFechas && ATAJOS.find(([m]) => {
    const p = periodoDe(m);
    return p.desde === periodo.desde && p.hasta === periodo.hasta;
  })?.[0];
  // Mientras llegan los datos nuevos se siguen viendo los anteriores, un poco apagados.
  const actualizando = datos && (datos.desde !== periodo.desde || datos.hasta !== periodo.hasta);
  const conPeriodo = ver === 'resumen' || ver === 'productos';

  return (
    <>
      <Barra titulo="Estadísticas" atras={`/c/${slug}/mas`} />
      <main className="contenido" style={{ paddingTop: 12 }}>
        <div className="secciones" role="tablist">
          {PESTANIAS.map(([k, t]) => (
            <button key={k} type="button" role="tab" aria-selected={ver === k} className="secciones__item" onClick={() => cambiarPestania(k)}>
              {t}
            </button>
          ))}
        </div>

        {conPeriodo && (
          <div className="periodo tarjeta">
            <div className="periodo__nav">
              <button type="button" className="periodo__flecha" aria-label="Período anterior" onClick={() => { setElegirFechas(false); setPeriodo(mover(periodo, -1)); }}>
                ‹
              </button>
              <div className="periodo__nombre">
                <strong>{nombrePeriodo(periodo)}</strong>
                {periodo.modo !== 'dia' && <span className="muy-tenue">{diasEntre(periodo.desde, periodo.hasta)} días</span>}
              </div>
              <button type="button" className="periodo__flecha" aria-label="Período siguiente" disabled={periodo.hasta >= hoy} onClick={() => { setElegirFechas(false); setPeriodo(mover(periodo, 1)); }}>
                ›
              </button>
            </div>
            <div className="chips chips--fila" style={{ marginTop: 10 }}>
              {ATAJOS.map(([m, t]) => (
                <Chip key={m} activo={atajoActivo === m} onClick={() => { setElegirFechas(false); setPeriodo(periodoDe(m)); }}>
                  {t}
                </Chip>
              ))}
              <Chip activo={elegirFechas} onClick={() => setElegirFechas(!elegirFechas)}>
                Elegir fechas
              </Chip>
            </div>
            {elegirFechas && (
              <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                <label className="campo" style={{ flex: 1, marginBottom: 0 }}>
                  <span>Desde</span>
                  <input className="input" type="date" value={periodo.desde} max={periodo.hasta} onChange={(e) => e.target.value && setPeriodo({ modo: 'libre', desde: e.target.value, hasta: periodo.hasta })} />
                </label>
                <label className="campo" style={{ flex: 1, marginBottom: 0 }}>
                  <span>Hasta</span>
                  <input className="input" type="date" value={periodo.hasta} min={periodo.desde} max={hoy} onChange={(e) => e.target.value && setPeriodo({ modo: 'libre', desde: periodo.desde, hasta: e.target.value })} />
                </label>
              </div>
            )}
          </div>
        )}

        <Aviso>{error}</Aviso>
        {conPeriodo && !datos && !error && <div className="cargando">Calculando…</div>}
        <div className={actualizando ? 'actualizando' : undefined}>
          {ver === 'resumen' && datos && <Resumen datos={datos} periodo={periodo} irAlDia={(dia) => { setElegirFechas(false); setPeriodo(periodoDe('dia', dia)); }} />}
          {ver === 'productos' && datos && <Productos datos={datos} cat={cat} slug={slug} />}
        </div>
        {ver === 'stock' && (stock ? <Stock stock={stock} slug={slug} /> : <div className="cargando">Calculando…</div>)}
        {ver === 'cierres' && <Cierres cierres={cierres} setCierres={setCierres} setError={setError} cat={cat} slug={slug} />}
      </main>
    </>
  );
}

/* ---------- Piezas comunes ---------- */

function Variacion({ actual, anterior }) {
  if (anterior === null || anterior === undefined) return null;
  if (!anterior) return <span className="variacion muy-tenue">{actual ? 'antes: 0' : '='}</span>;
  const pct = Math.round(((actual - anterior) / Math.abs(anterior)) * 100);
  if (pct === 0) return <span className="variacion muy-tenue">= igual</span>;
  return <span className={`variacion ${pct > 0 ? 'variacion--sube' : 'variacion--baja'}`}>{pct > 0 ? '▲' : '▼'} {Math.abs(pct)} %</span>;
}

function Segmentado({ opciones, valor, onCambiar, chico }) {
  return (
    <div className={`segmentado${chico ? ' segmentado--chico' : ''}`}>
      {opciones.map(([k, t]) => (
        <button key={k} type="button" aria-pressed={valor === k} onClick={() => onCambiar(k)}>
          {t}
        </button>
      ))}
    </div>
  );
}

function Tarjeta({ titulo, detalle, accion, children }) {
  return (
    <section className="seccion tarjeta grafico">
      <div className="grafico__cabeza">
        <div style={{ minWidth: 0 }}>
          <h3>{titulo}</h3>
          {detalle && <div className="muy-tenue grafico__detalle">{detalle}</div>}
        </div>
        {accion}
      </div>
      {children}
    </section>
  );
}

/** Globito al tocar o pasar por un gráfico. */
function Globo({ active, payload, titulo, lineas }) {
  if (!active || !payload || !payload.length) return null;
  const f = payload[0].payload;
  return (
    <div className="globo">
      <strong>{titulo(f)}</strong>
      {lineas(f).map((l) => (
        <div key={l}>{l}</div>
      ))}
    </div>
  );
}

/** Barras horizontales hechas con HTML: se leen bien en el celular y cada fila puede ser un link. */
function Barras({ filas, valor, etiqueta, nombre, link, total, apilada, colores }) {
  const max = Math.max(...filas.map(valor), 1);
  return (
    <ul className={`barras${apilada ? ' barras--apilada' : ''}`}>
      {filas.map((f, n) => {
        const contenido = (
          <>
            <span className="barras__nombre">{nombre(f, n)}</span>
            <span className="barras__pista">
              <span className="barras__relleno" style={{ width: `${Math.max(0, (valor(f) / max) * 100)}%`, background: colores ? undefined : n === 0 ? C.acento : undefined }} data-patron={colores ? n % NPAT : undefined} />
            </span>
            <span className="barras__valor">
              {etiqueta(f)}
              {total ? <span className="muy-tenue"> · {Math.round((valor(f) / total) * 100)} %</span> : null}
            </span>
          </>
        );
        return (
          <li key={n}>
            {link ? (
              <Link to={link(f)} className="barras__fila barras__fila--link">
                {contenido}
              </Link>
            ) : (
              <div className="barras__fila">{contenido}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ---------- Pestaña Ventas ---------- */

const METRICAS = {
  total: { nombre: 'Vendido', valor: (d) => d.total, mostrar: plata, eje: (n) => `$${compacto.format(n)}` },
  ventas: { nombre: 'Ventas', valor: (d) => d.ventas, mostrar: (n) => `${n} ${n === 1 ? 'venta' : 'ventas'}`, eje: (n) => compacto.format(n) },
  unidades: { nombre: 'Prendas', valor: (d) => d.unidades, mostrar: (n) => `${n} ${n === 1 ? 'prenda' : 'prendas'}`, eje: (n) => compacto.format(n) },
  ganancia: { nombre: 'Ganancia', valor: (d) => d.ganancia, mostrar: plata, eje: (n) => `$${compacto.format(n)}` },
};

/** Días del período con 0 donde no hubo ventas; si es largo, agrupa por semana. */
function serieDiaria(datos) {
  const hoy = fechaISO();
  const porDia = new Map(datos.porDia.map((d) => [d.dia, d]));
  const dias = [];
  for (let dia = datos.desde; dia <= datos.hasta && dia <= hoy && dias.length < 400; dia = sumarDias(dia, 1)) {
    const d = porDia.get(dia);
    dias.push({ dia, hasta: dia, total: d?.total || 0, ventas: d?.ventas || 0, unidades: d?.unidades || 0, ganancia: d?.ganancia || 0 });
  }
  if (dias.length <= 62) return { puntos: dias, agrupado: false };
  const semanas = [];
  for (const d of dias) {
    const ultima = semanas[semanas.length - 1];
    if (ultima && desdeISO(d.dia).getDay() !== 1) {
      ultima.hasta = d.dia;
      for (const k of ['total', 'ventas', 'unidades', 'ganancia']) ultima[k] += d[k];
    } else semanas.push({ ...d });
  }
  return { puntos: semanas, agrupado: true };
}

function Resumen({ datos, periodo, irAlDia }) {
  const v = datos.ventas;
  const ant = datos.anterior;
  const [metrica, setMetrica] = useState('total');
  const [elegido, setElegido] = useState(null);
  const conGanancia = Boolean(datos.ganancia);
  const m = METRICAS[metrica === 'ganancia' && !conGanancia ? 'total' : metrica];
  const { puntos, agrupado } = useMemo(() => serieDiaria(datos), [datos]);
  const unSoloDia = periodo.modo === 'dia' || puntos.length <= 1;
  const promedio = puntos.length ? puntos.reduce((s, p) => s + m.valor(p), 0) / puntos.length : 0;
  const puntoElegido = elegido && puntos.find((p) => p.dia === elegido);
  useEffect(() => setElegido(null), [datos]);

  const indicadores = [
    ['total', plata(v.total), `vendido en ${v.cantidad} ${v.cantidad === 1 ? 'venta' : 'ventas'}`, v.total, ant.total],
    ['ventas', plata(v.ticketPromedio), 'ticket promedio', v.ticketPromedio, ant.ticketPromedio],
    ['unidades', v.unidadesVendidas.toLocaleString('es-AR'), `prendas vendidas${v.unidadesDevueltas ? ` · ${v.unidadesDevueltas} devueltas` : ''}`, v.unidadesVendidas, ant.unidadesVendidas],
    conGanancia
      ? ['ganancia', plata(datos.ganancia.estimada), 'ganancia estimada', datos.ganancia.estimada, ant.ganancia]
      : [null, plata(v.descuentos), 'en descuentos', null, null],
  ];

  return (
    <>
      <div className="cifras" style={{ marginTop: 12 }}>
        {indicadores.map(([clave, valor, nombre, actual, anterior]) => {
          const Elemento = clave && !unSoloDia ? 'button' : 'div';
          return (
            <Elemento
              key={nombre}
              type={Elemento === 'button' ? 'button' : undefined}
              className={`cifra${Elemento === 'button' ? ' cifra--boton' : ''}${clave === metrica && !unSoloDia ? ' cifra--activa' : ''}`}
              onClick={Elemento === 'button' ? () => setMetrica(clave) : undefined}
            >
              <div className="cifra__valor">{valor}</div>
              <div className="cifra__nombre">{nombre}</div>
              {clave && <Variacion actual={actual} anterior={anterior} />}
            </Elemento>
          );
        })}
      </div>
      <p className="muy-tenue" style={{ margin: '8px 2px 0', fontSize: '0.82rem' }}>
        Las flechas comparan con {ant.desde === ant.hasta ? fechaCorta(ant.desde) : `${fechaCorta(ant.desde)} al ${fechaCorta(ant.hasta)}`} ({comparacionDe(periodo).texto}).
        {datos.ganancia && datos.ganancia.ventasSinCosto > 0 && ` La ganancia es aproximada: ${plata(datos.ganancia.ventasSinCosto)} vendidos no tienen costo cargado.`}
      </p>

      {v.cantidad === 0 && v.cambios === 0 ? (
        <div className="vacio">No hubo ventas en este período.</div>
      ) : (
        <>
          {unSoloDia ? (
            <PorHora datos={datos} />
          ) : (
            <Tarjeta
              titulo={`${m.nombre} ${agrupado ? 'por semana' : 'por día'}`}
              detalle={`Tocá los números de arriba para cambiar qué se ve. Promedio: ${m.mostrar(Math.round(promedio))} ${agrupado ? 'por semana' : 'por día'}.`}
            >
              <div className="grafico__lienzo">
                <ResponsiveContainer width="100%" height={220}>
                  <AreaChart data={puntos} margin={{ top: 8, right: 6, left: -8, bottom: 0 }} onClick={(e) => e && e.activeLabel && setElegido(e.activeLabel)}>
                    <defs>
                      <linearGradient id="relleno-ventas" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={C.acento} stopOpacity={0.35} />
                        <stop offset="100%" stopColor={C.acento} stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={C.borde} strokeDasharray="3 3" />
                    <XAxis dataKey="dia" {...ejes} tickFormatter={fechaCorta} minTickGap={24} />
                    <YAxis {...ejes} width={52} tickFormatter={m.eje} allowDecimals={false} />
                    <Tooltip
                      cursor={{ stroke: C.tinta3, strokeDasharray: '3 3' }}
                      content={
                        <Globo
                          titulo={(f) => (agrupado ? `Semana ${fechaCorta(f.dia)} al ${fechaCorta(f.hasta)}` : mayuscula(desdeISO(f.dia).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'short' })))}
                          lineas={(f) => [plata(f.total), `${f.ventas} ${f.ventas === 1 ? 'venta' : 'ventas'} · ${f.unidades} ${f.unidades === 1 ? 'prenda' : 'prendas'}`, ...(conGanancia ? [`Ganancia ${plata(f.ganancia)}`] : [])]}
                        />
                      }
                    />
                    {promedio > 0 && <ReferenceLine y={promedio} stroke={C.tinta3} strokeDasharray="4 4" />}
                    <Area type="linear" dataKey={m.valor} stroke={C.acento} strokeWidth={1.8} fill="url(#relleno-ventas)" activeDot={{ r: 5, fill: C.acento, stroke: '#fff', strokeWidth: 2 }} dot={puntos.length <= 14 ? { r: 3.5, fill: '#fff', stroke: C.acento, strokeWidth: 1.6 } : false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              {puntoElegido ? (
                <div className="elegido">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <strong>{agrupado ? `Semana ${fechaCorta(puntoElegido.dia)} al ${fechaCorta(puntoElegido.hasta)}` : mayuscula(desdeISO(puntoElegido.dia).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }))}</strong>
                    <div className="tenue">
                      {plata(puntoElegido.total)} · {puntoElegido.ventas} {puntoElegido.ventas === 1 ? 'venta' : 'ventas'} · {puntoElegido.unidades} {puntoElegido.unidades === 1 ? 'prenda' : 'prendas'}
                    </div>
                  </div>
                  {!agrupado && (
                    <button type="button" className="btn btn--chico" onClick={() => irAlDia(puntoElegido.dia)}>
                      Ver ese día
                    </button>
                  )}
                </div>
              ) : (
                <p className="muy-tenue grafico__pie">Tocá un {agrupado ? 'punto' : 'día'} del gráfico para ver el detalle.</p>
              )}
            </Tarjeta>
          )}

          <MediosDePago porMedio={datos.porMedio} />
          {!unSoloDia && <CuandoSeVende datos={datos} />}

          {datos.porVendedor.length > 1 && (
            <Tarjeta titulo="Por vendedor">
              <Barras filas={datos.porVendedor} valor={(f) => f.total} etiqueta={(f) => plata(f.total)} nombre={(f) => f.nombre} total={v.total} />
            </Tarjeta>
          )}
        </>
      )}

      <PlataFuera datos={datos} />
    </>
  );
}

function MediosDePago({ porMedio }) {
  const [activo, setActivo] = useState(null);
  const filas = porMedio.filter((f) => f.monto > 0);
  if (!filas.length) return null;
  const total = filas.reduce((s, f) => s + f.monto, 0);
  const sel = activo !== null ? filas[activo] : null;
  return (
    <Tarjeta titulo="Cómo pagaron" detalle="Tocá un medio para ver cuánto entró por ahí.">
      <div className="torta">
        <div className="torta__grafico">
          <ResponsiveContainer width="100%" height={180}>
            <PieChart>
              <defs><Patrones /></defs>
              <Pie data={filas} dataKey="monto" nameKey="medio" innerRadius={56} outerRadius={84} paddingAngle={2} stroke="#0a0a0a" strokeWidth={1} onClick={(_, i) => setActivo(activo === i ? null : i)} isAnimationActive>
                {filas.map((f, i) => (
                  <Cell key={f.medio} fill={PALETA[i % PALETA.length]} opacity={activo === null || activo === i ? 1 : 0.25} style={{ cursor: 'pointer', outline: 'none' }} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="torta__centro">
            <strong>{sel ? `${Math.round((sel.monto / total) * 100)} %` : plata(total)}</strong>
            <span className="muy-tenue">{sel ? sel.medio : 'total'}</span>
          </div>
        </div>
        <ul className="leyenda">
          {filas.map((f, i) => (
            <li key={f.medio}>
              <button type="button" className={`leyenda__item${activo === i ? ' leyenda__item--activo' : ''}`} onClick={() => setActivo(activo === i ? null : i)}>
                <span className="leyenda__color" data-patron={i % NPAT} />
                <span style={{ flex: 1, minWidth: 0 }}>
                  {f.medio}
                  <span className="muy-tenue"> · {f.ventas} {f.ventas === 1 ? 'venta' : 'ventas'}</span>
                </span>
                <span className="num">{plata(f.monto)}</span>
                <span className="num muy-tenue leyenda__pct">{Math.round((f.monto / total) * 100)} %</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </Tarjeta>
  );
}

function PorHora({ datos }) {
  if (datos.porHora.length === 0) return null;
  const desde = Math.min(...datos.porHora.map((h) => h.hora));
  const hasta = Math.max(...datos.porHora.map((h) => h.hora));
  const mapa = new Map(datos.porHora.map((h) => [h.hora, h]));
  const filas = [];
  for (let h = desde; h <= hasta; h++) filas.push({ hora: h, ventas: mapa.get(h)?.ventas || 0, total: mapa.get(h)?.total || 0 });
  const mejor = filas.reduce((a, b) => (b.total > a.total ? b : a), filas[0]);
  return (
    <Tarjeta titulo="Ventas por hora" detalle={`La hora más fuerte fue de ${mejor.hora} a ${mejor.hora + 1} h.`}>
      <div className="grafico__lienzo">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={filas} margin={{ top: 8, right: 6, left: -8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={C.borde} strokeDasharray="3 3" />
            <XAxis dataKey="hora" {...ejes} tickFormatter={(h) => `${h}h`} />
            <YAxis {...ejes} width={52} tickFormatter={(n) => `$${compacto.format(n)}`} />
            <Tooltip cursor={{ fill: 'rgba(22,21,15,0.05)' }} content={<Globo titulo={(f) => `De ${f.hora} a ${f.hora + 1} h`} lineas={(f) => [plata(f.total), `${f.ventas} ${f.ventas === 1 ? 'venta' : 'ventas'}`]} />} />
            <Bar dataKey="total" radius={0}>
              {filas.map((f) => (
                <Cell stroke="#0a0a0a" key={f.hora} fill={f.hora === mejor.hora ? C.acento : C.acentoSuave} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </Tarjeta>
  );
}

function CuandoSeVende({ datos }) {
  const [modo, setModo] = useState('dias');
  const [medir, setMedir] = useState('total');
  let filas;
  if (modo === 'dias') {
    const mapa = new Map(datos.porDiaSemana.map((d) => [d.dia, d]));
    filas = [1, 2, 3, 4, 5, 6, 7].map((d) => ({ clave: d, nombre: DIAS_CORTO[d], ventas: mapa.get(d)?.ventas || 0, total: Math.max(0, mapa.get(d)?.total || 0) }));
  } else {
    if (!datos.porHora.length) return null;
    const desde = Math.min(...datos.porHora.map((h) => h.hora));
    const hasta = Math.max(...datos.porHora.map((h) => h.hora));
    const mapa = new Map(datos.porHora.map((h) => [h.hora, h]));
    filas = [];
    for (let h = desde; h <= hasta; h++) filas.push({ clave: h, nombre: `${h}h`, ventas: mapa.get(h)?.ventas || 0, total: mapa.get(h)?.total || 0 });
  }
  const suma = filas.reduce((s, f) => s + f[medir], 0);
  const mejor = filas.reduce((a, b) => (b[medir] > a[medir] ? b : a), filas[0]);
  const frase =
    suma === 0
      ? 'Sin ventas para comparar.'
      : modo === 'dias'
        ? `Se vende más los ${DIAS_LARGO[mejor.clave]} (${Math.round((mejor[medir] / suma) * 100)} % ${medir === 'total' ? 'de la plata' : 'de las ventas'}).`
        : `El horario más fuerte es de ${mejor.clave} a ${mejor.clave + 1} h.`;
  return (
    <Tarjeta
      titulo="Cuándo se vende"
      detalle={frase}
      accion={<Segmentado chico opciones={[['dias', 'Días'], ['horas', 'Horas']]} valor={modo} onCambiar={setModo} />}
    >
      <div className="grafico__lienzo">
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={filas} margin={{ top: 8, right: 6, left: -8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={C.borde} strokeDasharray="3 3" />
            <XAxis dataKey="nombre" {...ejes} interval={modo === 'horas' && filas.length > 10 ? 1 : 0} />
            <YAxis {...ejes} width={52} allowDecimals={false} tickFormatter={medir === 'total' ? (n) => `$${compacto.format(n)}` : (n) => compacto.format(n)} />
            <Tooltip
              cursor={{ fill: 'rgba(22,21,15,0.05)' }}
              content={<Globo titulo={(f) => (modo === 'dias' ? mayuscula(DIAS_LARGO[f.clave]) : `De ${f.clave} a ${f.clave + 1} h`)} lineas={(f) => [plata(f.total), `${f.ventas} ${f.ventas === 1 ? 'venta' : 'ventas'}`]} />}
            />
            <Bar dataKey={medir} radius={0}>
              {filas.map((f) => (
                <Cell stroke="#0a0a0a" key={f.clave} fill={f.clave === mejor.clave && suma > 0 ? C.acento : C.acentoSuave} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div style={{ marginTop: 8 }}>
        <Segmentado chico opciones={[['total', 'Por plata'], ['ventas', 'Por cantidad de ventas']]} valor={medir} onCambiar={setMedir} />
      </div>
    </Tarjeta>
  );
}

function PlataFuera({ datos }) {
  const { dinero, compras } = datos;
  if (!dinero.egresos.length && !dinero.ingresos.length && !compras.cantidad) return null;
  return (
    <Tarjeta titulo="Plata fuera de las ventas" detalle="Gastos, retiros, ingresos y compras a proveedores del período.">
      <dl className="cuentas" style={{ marginTop: 8 }}>
        {compras.cantidad > 0 && (
          <>
            <dt>
              Compras ({compras.cantidad}, {compras.unidades} {compras.unidades === 1 ? 'prenda' : plural('prenda')})
            </dt>
            <dd className="num">{plata(compras.total)}</dd>
          </>
        )}
        {dinero.egresos.map((d) => (
          <span key={`e${d.concepto}`} style={{ display: 'contents' }}>
            <dt>{d.concepto}</dt>
            <dd className="num texto-error">− {plata(d.monto)}</dd>
          </span>
        ))}
        {dinero.ingresos.map((d) => (
          <span key={`i${d.concepto}`} style={{ display: 'contents' }}>
            <dt>{d.concepto}</dt>
            <dd className="num texto-ok">+ {plata(d.monto)}</dd>
          </span>
        ))}
      </dl>
    </Tarjeta>
  );
}

/* ---------- Pestaña Productos ---------- */

function Productos({ datos, cat, slug }) {
  const [medir, setMedir] = useState('unidades');
  const a1 = cat?.atributo(1);
  const a2 = cat?.atributo(2);
  const grupos = [
    ['tipo', 'Tipo', datos.porTipo],
    ...(a1 ? [['v1', a1.nombre, datos.porValor1]] : []),
    ...(a2 ? [['v2', a2.nombre, datos.porValor2]] : []),
  ].filter(([, , filas]) => filas.length > 0);
  const [grupo, setGrupo] = useState('tipo');
  const filasGrupo = (grupos.find(([k]) => k === grupo) || grupos[0])?.[2] || [];
  const valor = (f) => Math.max(0, medir === 'unidades' ? f.unidades : f.monto);
  const etiqueta = (f) => (medir === 'unidades' ? `${f.unidades} u.` : plata(f.monto));
  const top = [...datos.top].sort((a, b) => valor(b) - valor(a));
  const totalGrupo = filasGrupo.reduce((s, f) => s + valor(f), 0);

  if (datos.ventas.cantidad === 0 && datos.ventas.cambios === 0) return <div className="vacio">No hubo ventas en este período.</div>;
  return (
    <>
      <div style={{ marginTop: 12 }}>
        <Segmentado opciones={[['unidades', 'Medir por prendas'], ['monto', 'Medir por plata']]} valor={medir} onCambiar={setMedir} />
      </div>
      <Tarjeta titulo="Lo más vendido" detalle="Tocá un producto para abrir su ficha.">
        <Barras filas={top} valor={valor} etiqueta={etiqueta} nombre={(f, n) => `${n + 1}. ${f.nombre}`} link={(f) => `/c/${slug}/m/${f.id}`} apilada />
      </Tarjeta>
      {grupos.length > 0 && (
        <Tarjeta
          titulo={`Por ${(grupos.find(([k]) => k === grupo) || grupos[0])[1].toLowerCase()}`}
          accion={grupos.length > 1 && <Segmentado chico opciones={grupos.map(([k, t]) => [k, t])} valor={(grupos.find(([k]) => k === grupo) || grupos[0])[0]} onCambiar={setGrupo} />}
        >
          <Barras filas={filasGrupo} valor={valor} etiqueta={etiqueta} nombre={(f) => f.nombre} total={totalGrupo} colores />
        </Tarjeta>
      )}
    </>
  );
}

/* ---------- Pestaña Stock ---------- */

function Stock({ stock, slug }) {
  const [lista, setLista] = useState(stock.reponer.length ? 'reponer' : 'quietos');
  return (
    <>
      <div className="cifras" style={{ marginTop: 12 }}>
        <div className="cifra">
          <div className="cifra__valor">{Number(stock.unidades).toLocaleString('es-AR')}</div>
          <div className="cifra__nombre">prendas en {stock.modelos} productos</div>
        </div>
        <div className="cifra">
          <div className="cifra__valor">{plata(stock.valorVenta)}</div>
          <div className="cifra__nombre">valen a precio de venta</div>
        </div>
        {stock.valorCosto !== null && (
          <div className="cifra">
            <div className="cifra__valor">{plata(stock.valorCosto)}</div>
            <div className="cifra__nombre">a costo{stock.unidadesSinCosto ? ` (${stock.unidadesSinCosto} sin costo)` : ''}</div>
          </div>
        )}
        {stock.valorCosto !== null && stock.valorCosto > 0 && (
          <div className="cifra">
            <div className="cifra__valor">{plata(stock.valorVenta - stock.valorCosto)}</div>
            <div className="cifra__nombre">ganancia si se vende todo</div>
          </div>
        )}
      </div>
      <div style={{ marginTop: 16 }}>
        <Segmentado
          opciones={[
            ['reponer', `Para reponer (${stock.reponer.length})`],
            ['quietos', `No se venden (${stock.sinMovimiento.length})`],
          ]}
          valor={lista}
          onCambiar={setLista}
        />
      </div>
      {lista === 'reponer' ? (
        <section className="seccion tarjeta">
          <p className="muy-tenue" style={{ margin: '0 0 8px' }}>
            Se vendieron en los últimos 30 días y quedan 0 o 1.
          </p>
          {stock.reponer.length === 0 ? (
            <p className="tenue">Nada para reponer por ahora.</p>
          ) : (
            <ul className="lista">
              {stock.reponer.map((r) => (
                <li key={r.varianteId}>
                  <Link to={`/c/${slug}/m/${r.modeloId}`} style={{ flex: 1, minWidth: 0, textDecoration: 'none' }}>
                    <span className="codigo">{r.codigo}</span> <span className="tenue">{r.nombre}</span>
                    <div className="muy-tenue">Vendidas en 30 días: {r.vendidas}</div>
                  </Link>
                  <span className={`badge ${r.stock === 0 ? 'badge--error' : 'badge--alerta'}`}>{r.stock === 0 ? 'Sin stock' : 'Queda 1'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <section className="seccion tarjeta">
          <p className="muy-tenue" style={{ margin: '0 0 8px' }}>
            Con stock y sin ventas en los últimos 60 días: candidatos a liquidar o a mover de lugar.
          </p>
          {stock.sinMovimiento.length === 0 ? (
            <p className="tenue">Todo se está moviendo.</p>
          ) : (
            <ul className="lista">
              {stock.sinMovimiento.map((m) => (
                <li key={m.id}>
                  <Link to={`/c/${slug}/m/${m.id}`} style={{ flex: 1, minWidth: 0, textDecoration: 'none' }}>
                    {m.nombre}
                    <div className="muy-tenue">{m.ultimaVenta ? `Última venta ${fechaHora(m.ultimaVenta)}` : 'Nunca se vendió'}</div>
                  </Link>
                  <span className="num">{m.stock} u.</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </>
  );
}

/* ---------- Pestaña Cierres ---------- */

function Cierres({ cierres, setCierres, setError, cat, slug }) {
  const [tipo, setTipo] = useState('mensual');
  const [ver, setVer] = useState(null);
  const [generando, setGenerando] = useState(false);
  const delTipo = cierres.filter((c) => c.tipo === tipo);
  const serie = [...delTipo].sort((a, b) => (a.desde < b.desde ? -1 : 1)).slice(-12);

  const generar = async () => {
    setGenerando(true);
    try {
      const c = await api('/cierres', { metodo: 'POST', datos: { tipo } });
      const lista = await api('/cierres');
      setCierres(lista);
      setVer(lista.find((x) => x.tipo === c.tipo && x.desde === c.desde) || null);
    } catch (e) {
      setError(e.message);
    } finally {
      setGenerando(false);
    }
  };
  const nombre = (c) => (c.tipo === 'semanal' ? `Semana ${fechaCorta(c.desde)} al ${fechaCorta(c.hasta)}` : mayuscula(desdeISO(c.desde).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })));

  return (
    <>
      <div style={{ marginTop: 12 }}>
        <Segmentado opciones={[['mensual', 'Mensuales'], ['semanal', 'Semanales']]} valor={tipo} onCambiar={setTipo} />
      </div>
      <p className="muy-tenue" style={{ margin: '10px 2px' }}>
        Un cierre guarda una foto de los números {tipo === 'semanal' ? 'de la semana' : 'del mes'}. Si lo generás antes de que termine, después lo podés actualizar.
      </p>
      <button type="button" className="btn btn--ancho" disabled={generando} onClick={generar}>
        {generando ? 'Generando…' : tipo === 'semanal' ? 'Generar el cierre de esta semana' : 'Generar el cierre de este mes'}
      </button>

      {serie.length > 1 && (
        <Tarjeta titulo="Cómo vienen" detalle="Tocá una barra para abrir ese cierre.">
          <div className="grafico__lienzo">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={serie.map((c) => ({ ...c, total: c.datos.ventas.total }))} margin={{ top: 8, right: 6, left: -8, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={C.borde} strokeDasharray="3 3" />
                <XAxis dataKey="desde" {...ejes} tickFormatter={(d) => (tipo === 'semanal' ? fechaCorta(d) : desdeISO(d).toLocaleDateString('es-AR', { month: 'short' }))} />
                <YAxis {...ejes} width={52} tickFormatter={(n) => `$${compacto.format(n)}`} />
                <Tooltip cursor={{ fill: 'rgba(22,21,15,0.05)' }} content={<Globo titulo={nombre} lineas={(c) => [plata(c.datos.ventas.total), `${c.datos.ventas.cantidad} ventas${c.datos.completo ? '' : ' · en curso'}`]} />} />
                <Bar dataKey="total" radius={0} onClick={(d) => setVer(cierres.find((c) => c.id === (d.payload || d).id) || null)} style={{ cursor: 'pointer' }}>
                  {serie.map((c) => (
                    <Cell stroke="#0a0a0a" key={c.id} fill={c.datos.completo ? C.acento : C.acentoSuave} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Tarjeta>
      )}

      {delTipo.length === 0 ? (
        <div className="vacio">Todavía no hay cierres {tipo === 'semanal' ? 'semanales' : 'mensuales'}.</div>
      ) : (
        <ul className="lista tarjeta seccion" style={{ padding: '0 14px' }}>
          {delTipo.map((c, i) => {
            const previo = delTipo[i + 1];
            return (
              <li key={c.id}>
                <button type="button" className="fila-boton" onClick={() => setVer(c)}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div>{nombre(c)}</div>
                    <div className="muy-tenue">
                      {c.datos.ventas.cantidad} ventas{!c.datos.completo && ' · en curso'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <strong className="num">{plata(c.datos.ventas.total)}</strong>
                    {previo && (
                      <div>
                        <Variacion actual={c.datos.ventas.total} anterior={previo.datos.ventas.total} />
                      </div>
                    )}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {ver && (
        <Hoja titulo={nombre(ver)} onCerrar={() => setVer(null)}>
          {!ver.datos.completo && (
            <div className="aviso aviso--info" style={{ marginTop: 0 }}>
              El período no terminó: volvé a generarlo al final para tener los números completos.
            </div>
          )}
          <DetalleCierre datos={ver.datos} cat={cat} slug={slug} />
          {ver.datos.cajas && (
            <p className="tenue">
              Cajas cerradas: {ver.datos.cajas.cerradas}
              {ver.datos.cajas.cerradas > 0 && ` · diferencia total ${plata(ver.datos.cajas.diferencia)}`}
            </p>
          )}
          {ver.datos.stock && (
            <p className="tenue">
              Stock al generar: {ver.datos.stock.unidades} prendas ({plata(ver.datos.stock.valorVenta)} a precio de venta)
            </p>
          )}
          <p className="muy-tenue">Actualizado {fechaHora(ver.actualizado)}</p>
        </Hoja>
      )}
    </>
  );
}

function DetalleCierre({ datos, slug }) {
  const v = datos.ventas;
  return (
    <>
      <div className="cifras">
        <div className="cifra">
          <div className="cifra__valor">{plata(v.total)}</div>
          <div className="cifra__nombre">vendido en {v.cantidad} ventas</div>
        </div>
        <div className="cifra">
          <div className="cifra__valor">{plata(v.ticketPromedio)}</div>
          <div className="cifra__nombre">ticket promedio</div>
        </div>
        <div className="cifra">
          <div className="cifra__valor">{v.unidadesVendidas}</div>
          <div className="cifra__nombre">prendas vendidas</div>
        </div>
        <div className="cifra">
          <div className="cifra__valor">{datos.ganancia ? plata(datos.ganancia.estimada) : plata(v.descuentos)}</div>
          <div className="cifra__nombre">{datos.ganancia ? 'ganancia estimada' : 'en descuentos'}</div>
        </div>
      </div>
      {datos.porMedio.length > 0 && (
        <section className="seccion">
          <h3 style={{ marginBottom: 8 }}>Cómo pagaron</h3>
          <Barras filas={datos.porMedio} valor={(f) => f.monto} etiqueta={(f) => plata(f.monto)} nombre={(f) => f.medio} total={datos.porMedio.reduce((s, f) => s + f.monto, 0)} />
        </section>
      )}
      {datos.top.length > 0 && (
        <section className="seccion">
          <h3 style={{ marginBottom: 8 }}>Lo más vendido</h3>
          <Barras filas={datos.top.slice(0, 5)} valor={(f) => f.unidades} etiqueta={(f) => `${f.unidades} u.`} nombre={(f) => f.nombre} link={(f) => `/c/${slug}/m/${f.id}`} />
        </section>
      )}
    </>
  );
}
