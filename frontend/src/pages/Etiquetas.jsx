import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { QRCodeSVG } from 'qrcode.react';
import Logo from '../components/Logo';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { useSesion } from '../lib/sesion';
import { Barra } from '../components/Layout';
import { Aviso, Chip, Hoja, Paso } from '../components/Comunes';
import { IconoBasura, IconoBuscar, IconoCerrar, IconoImprimir } from '../components/Iconos';

/**
 * Hoja A4 de etiquetas con QR para imprimir en una impresora común y
 * recortar. Tres tamaños, contenido a elección y "empezar en la posición N"
 * para aprovechar hojas de etiquetas autoadhesivas ya usadas.
 */
const TAMANIOS = {
  chica: { nombre: 'Chica', cols: 4, filas: 10, ancho: 49.5, alto: 28, qr: 20, escala: 0.8, uso: 'Para colgar de la percha o pegar en la bolsa' },
  mediana: { nombre: 'Mediana', cols: 3, filas: 8, ancho: 66, alto: 35, qr: 26, escala: 1, uso: 'La de siempre: entra todo cómodo' },
  grande: { nombre: 'Grande', cols: 2, filas: 6, ancho: 99, alto: 46, qr: 36, escala: 1.25, uso: 'Para la vidriera o carteles de precio' },
};
const CLAVE_PREFS = 'sisges_etiquetas';

function leerPrefs() {
  try {
    return { tamanio: 'mediana', precio: true, nombre: true, detalle: true, comercio: false, ubicacion: false, ...JSON.parse(localStorage.getItem(CLAVE_PREFS)) };
  } catch {
    return { tamanio: 'mediana', precio: true, nombre: true, detalle: true, comercio: false, ubicacion: false };
  }
}

export default function Etiquetas() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const { sesion } = useSesion();
  const [items, setItems] = useState([]); // { varianteId, codigo, nombre, detalle, precio, ubicacion, cantidad }
  const [prefs, setPrefs] = useState(leerPrefs);
  const [inicio, setInicio] = useState(1);
  const [texto, setTexto] = useState('');
  const refBuscador = useRef(null);
  const [resultados, setResultados] = useState(null);
  const [error, setError] = useState(null);
  const [cargando, setCargando] = useState(null);
  const [ayuda, setAyuda] = useState(false);
  const [confirmarTodo, setConfirmarTodo] = useState(null);

  const tam = TAMANIOS[prefs.tamanio] || TAMANIOS.mediana;
  // Con muchos datos prendidos la letra se achica un poco y el nombre va en una línea, para que todo entre.
  const camposPrendidos = ['comercio', 'detalle', 'nombre', 'precio', 'ubicacion'].filter((c) => prefs[c]).length;
  const apretada = camposPrendidos >= (prefs.tamanio === 'chica' ? 4 : 5);
  const porHoja = tam.cols * tam.filas;
  const tiendaPrendida = Boolean(sesion?.funcionalidades?.tienda_online);

  useEffect(() => {
    try {
      localStorage.setItem(CLAVE_PREFS, JSON.stringify(prefs));
    } catch {
      /* sin almacenamiento */
    }
  }, [prefs]);
  const cambiarPref = (clave, valor) => setPrefs((p) => ({ ...p, [clave]: valor }));

  // Agrega todas las variantes de un modelo (cantidad = stock) o una sola.
  const agregarModelo = async (modeloId, soloVarianteId = null) => {
    const f = await api(`/modelos/${modeloId}`);
    const nuevas = f.variantes
      .filter((v) => (soloVarianteId ? v.id === soloVarianteId : v.stock > 0 || f.variantes.every((x) => x.stock <= 0)))
      .map((v) => ({
        varianteId: v.id,
        codigo: v.codigo,
        nombre: f.nombre,
        detalle: [v.valor1?.nombre, v.valor2?.nombre].filter(Boolean).join(' · '),
        precio: f.precio,
        ubicacion: f.ubicacion,
        cantidad: soloVarianteId ? 1 : Math.max(v.stock, 1),
      }));
    setItems((lista) => {
      const ya = new Set(lista.map((i) => i.varianteId));
      return [...lista, ...nuevas.filter((n) => !ya.has(n.varianteId))];
    });
  };

  const agregarVarios = async (ids, etiqueta) => {
    setError(null);
    setCargando(etiqueta);
    try {
      for (const id of ids) await agregarModelo(id);
    } catch (e) {
      setError(e.message);
    } finally {
      setCargando(null);
    }
  };

  useEffect(() => {
    const modelo = Number(params.get('modelo'));
    if (modelo) agregarModelo(modelo, Number(params.get('variante')) || null).catch((e) => setError(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const buscar = (e) => e.preventDefault();

  // Los resultados se van filtrando mientras se escribe.
  useEffect(() => {
    const q = texto.trim();
    if (!q) {
      setResultados(null);
      return undefined;
    }
    let vigente = true;
    const t = setTimeout(() => {
      api('/modelos', { query: { q, conStock: '0', limite: 20 } })
        .then((r) => { if (vigente) { setError(null); setResultados(r.resultados); } })
        .catch((err) => vigente && setError(err.message));
    }, 250);
    return () => { vigente = false; clearTimeout(t); };
  }, [texto]);

  const ultimosCargados = async () => {
    const r = await api('/modelos', { query: { conStock: '1', limite: 10 } }).catch((e) => setError(e.message));
    if (r) agregarVarios(r.resultados.map((m) => m.id), 'Agregando los últimos cargados…');
  };
  const pedirTodo = async () => {
    const r = await api('/modelos', { query: { conStock: '1', limite: 200 } }).catch((e) => setError(e.message));
    if (r) setConfirmarTodo(r.resultados);
  };

  const etiquetas = useMemo(() => items.flatMap((i) => Array.from({ length: i.cantidad }, () => i)), [items]);
  const salto = Math.min(Math.max(1, Number(inicio) || 1), porHoja) - 1;
  const conHuecos = [...Array.from({ length: etiquetas.length ? salto : 0 }, () => null), ...etiquetas];
  const hojas = [];
  for (let i = 0; i < conHuecos.length; i += porHoja) hojas.push(conHuecos.slice(i, i + porHoja));
  const urlQr = (codigo) => `${window.location.origin}/panel/p/${encodeURIComponent(codigo)}`;
  const ejemplo = items[0]?.codigo || '0147-MN';

  const estiloHoja = {
    '--cols': tam.cols,
    '--ancho': `${tam.ancho}mm`,
    '--alto': `${tam.alto}mm`,
    '--qr': `${tam.qr}mm`,
    '--escala': tam.escala,
  };

  const irAlBuscador = () => {
    refBuscador.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    refBuscador.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <div className="no-imprimir">
        <Barra titulo="Etiquetas" />
        <main className="contenido" style={{ paddingTop: 14 }}>
          <button type="button" className="tarjeta ayuda-qr" onClick={() => setAyuda(true)}>
            <QRCodeSVG value={urlQr(ejemplo)} size={96} level="M" className="ayuda-qr__qr" />
            <div style={{ textAlign: 'left' }}>
              <strong>¿Para qué sirve el QR?</strong>
              <div className="tenue" style={{ fontSize: '0.92rem' }}>
                Escaneado con el celular del local abre el producto o lo suma a la venta. {tiendaPrendida ? 'Un cliente lo ve en tu tienda online.' : ''} Tocá para ver todo.
              </div>
            </div>
          </button>

          <h2 style={{ margin: '18px 0 8px' }}>1. Elegí qué productos</h2>
          <form className="buscador" onSubmit={buscar}>
            <IconoBuscar />
            <input ref={refBuscador} className="input" type="search" placeholder="Agregar producto (código o nombre)" aria-label="Agregar producto" value={texto} onChange={(e) => setTexto(e.target.value)} enterKeyHint="search" />
            {texto && (
              <button type="button" className="icono-btn" aria-label="Borrar búsqueda" onClick={() => setTexto('')}>
                <IconoCerrar />
              </button>
            )}
          </form>
          <div className="chips" style={{ marginTop: 10 }}>
            <Chip onClick={ultimosCargados} disabled={Boolean(cargando)}>
              Últimos 10 cargados
            </Chip>
            <Chip onClick={pedirTodo} disabled={Boolean(cargando)}>
              Todo lo que tiene stock
            </Chip>
          </div>
          {cargando && <div className="muy-tenue" style={{ marginTop: 8 }}>{cargando}</div>}
          <Aviso>{error}</Aviso>
          {resultados && (
            <ul className="lista tarjeta" style={{ marginTop: 10, padding: '0 14px' }}>
              {resultados.length === 0 && <li className="tenue">Sin resultados.</li>}
              {resultados.map((m) => (
                <li key={m.id}>
                  {m.foto ? <img className="miniatura" src={m.foto} alt="" /> : <div className="miniatura" />}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="codigo muy-tenue">{m.codigoBase}</div>
                    <div>{m.nombre}</div>
                    <div className="muy-tenue">{m.stockTotal} en stock</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn--chico"
                    onClick={() =>
                      agregarModelo(m.id, m.varianteBuscada?.id || null)
                        .then(() => {
                          setResultados(null);
                          setTexto('');
                        })
                        .catch((e) => setError(e.message))
                    }
                  >
                    Agregar
                  </button>
                </li>
              ))}
            </ul>
          )}

          <section className="seccion tarjeta">
            <h2>2. Cómo se ven</h2>
            <div className="etiqueta-campo" style={{ marginTop: 12 }}>
              Tamaño
            </div>
            <div className="chips">
              {Object.entries(TAMANIOS).map(([k, t]) => (
                <Chip key={k} activo={prefs.tamanio === k} onClick={() => cambiarPref('tamanio', k)}>
                  {t.nombre} · {t.cols * t.filas} por hoja
                </Chip>
              ))}
            </div>
            <p className="muy-tenue" style={{ margin: '6px 0 0' }}>
              {tam.uso}. Cada una mide {String(tam.ancho).replace('.', ',')} × {tam.alto} mm.
            </p>
            <div className="etiqueta-campo" style={{ marginTop: 14 }}>
              Qué dice
            </div>
            <div className="chips">
              <Chip activo={prefs.detalle} onClick={() => cambiarPref('detalle', !prefs.detalle)}>
                Talle y color
              </Chip>
              <Chip activo={prefs.nombre} onClick={() => cambiarPref('nombre', !prefs.nombre)}>
                Nombre
              </Chip>
              <Chip activo={prefs.precio} onClick={() => cambiarPref('precio', !prefs.precio)}>
                Precio
              </Chip>
              <Chip activo={prefs.comercio} onClick={() => cambiarPref('comercio', !prefs.comercio)}>
                Nombre del local
              </Chip>
              <Chip activo={prefs.ubicacion} onClick={() => cambiarPref('ubicacion', !prefs.ubicacion)}>
                Dónde se guarda
              </Chip>
            </div>
            <p className="muy-tenue" style={{ margin: '6px 0 0' }}>
              El código va siempre. Si cambiás precios seguido, imprimí sin precio: al escanear el QR se ve el precio actual.
            </p>
            <label className="campo" style={{ marginTop: 14, marginBottom: 0 }}>
              <span>Empezar en la etiqueta número (para hojas ya usadas)</span>
              <input className="input num" type="number" inputMode="numeric" min={1} max={porHoja} value={inicio} onChange={(e) => setInicio(e.target.value)} style={{ maxWidth: 140 }} />
            </label>
          </section>

          {items.length === 0 ? (
            <div className="vacio">
              <p>Todavía no agregaste productos.</p>
              <div className="chips" style={{ justifyContent: 'center', marginBottom: 10 }}>
                <Chip onClick={irAlBuscador}>Buscar un producto</Chip>
                <Chip onClick={ultimosCargados} disabled={Boolean(cargando)}>
                  Últimos 10 cargados
                </Chip>
                <Chip onClick={pedirTodo} disabled={Boolean(cargando)}>
                  Todo lo que tiene stock
                </Chip>
              </div>
              <p className="muy-tenue">También podés entrar a un producto y tocar «Imprimir etiquetas».</p>
              <p className="muy-tenue">Por defecto sale una etiqueta por cada prenda en stock. Si no tenés impresora, alcanza con escribir el código a mano (ej. {ejemplo}).</p>
            </div>
          ) : (
            <>
              <section className="seccion">
                <h2>
                  {items.length} {items.length === 1 ? 'código' : 'códigos'} · {etiquetas.length} etiquetas
                </h2>
                <ul className="lista">
                  {items.map((i) => (
                    <li key={i.varianteId}>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span className="codigo" style={{ fontWeight: 700 }}>
                          {i.codigo}
                        </span>{' '}
                        <span className="tenue">{i.detalle}</span>
                        <div className="muy-tenue" style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {i.nombre}
                        </div>
                      </div>
                      <div style={{ width: 120 }}>
                        <Paso valor={i.cantidad} onCambiar={(n) => setItems((l) => l.map((x) => (x.varianteId === i.varianteId ? { ...x, cantidad: n } : x)))} etiqueta={`Etiquetas de ${i.codigo}`} max={500} />
                      </div>
                      <button type="button" className="icono-btn" aria-label={`Quitar ${i.codigo}`} onClick={() => setItems((l) => l.filter((x) => x.varianteId !== i.varianteId))}>
                        <IconoBasura />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              <div className="botonera" style={{ marginTop: 12 }}>
                <button type="button" className="btn" onClick={() => setItems([])}>
                  Vaciar
                </button>
                <button type="button" className="btn btn--primario" disabled={etiquetas.length === 0} onClick={() => window.print()}>
                  <IconoImprimir /> Imprimir {etiquetas.length} ({hojas.length} {hojas.length === 1 ? 'hoja' : 'hojas'})
                </button>
              </div>
              <p className="muy-tenue" style={{ marginTop: 8 }}>
                Al imprimir: papel A4, escala 100% (“tamaño real”) y márgenes predeterminados. Probá primero con una hoja común antes de usar autoadhesivas.
              </p>
              <h2 style={{ margin: '20px 0 8px' }}>Vista previa</h2>
            </>
          )}
        </main>
      </div>

      <div className="hojas-a4">
        {hojas.map((hoja, n) => (
          <div className="a4" key={n} style={estiloHoja}>
            {hoja.map((e, k) =>
              e ? (
                <div className={apretada ? 'etq etq--apretada' : 'etq'} key={k}>
                  <QRCodeSVG value={urlQr(e.codigo)} size={256} level="M" className="etq__qr" />
                  <Logo invertido className="etq__logo" />
                  <div className="etq__texto">
                    {prefs.comercio && <div className="etq__comercio">{sesion?.comercio.nombre}</div>}
                    <div className="etq__codigo">{e.codigo}</div>
                    {prefs.detalle && e.detalle && <div className="etq__detalle">{e.detalle}</div>}
                    {prefs.nombre && <div className="etq__nombre">{e.nombre}</div>}
                    {prefs.precio && <div className="etq__precio">{plata(e.precio)}</div>}
                    {prefs.ubicacion && e.ubicacion && <div className="etq__ubicacion">{e.ubicacion}</div>}
                  </div>
                </div>
              ) : (
                <div className="etq etq--vacia" key={k} />
              )
            )}
          </div>
        ))}
      </div>

      {ayuda && (
        <Hoja titulo="¿Para qué sirve el QR?" onCerrar={() => setAyuda(false)}>
          <p className="tenue" style={{ marginTop: 0 }}>
            Cada etiqueta tiene un QR con la dirección de ESA prenda (modelo, talle y color). Sirve para cuatro cosas:
          </p>
          <ol className="pasos-ayuda">
            <li>
              <strong>Ver la prenda al instante.</strong> Con el celular del local (con la sesión iniciada) apuntás la cámara al QR y se abre la ficha: precio actual, stock de cada talle y color, dónde está guardada y el historial. Desde ahí la sumás a la venta.
            </li>
            <li>
              <strong>Vender más rápido.</strong> En <Link to={`/panel/vender`}>Vender</Link>, el botón del QR abre la cámara: escaneás y la prenda se agrega directo al carrito, sin escribir nada.
            </li>
            <li>
              <strong>Que la vea un cliente.</strong>{' '}
              {tiendaPrendida
                ? 'Como tu tienda online está prendida, si un cliente escanea el QR con su celular ve la prenda en tu catálogo: fotos, talles disponibles y precio, con un botón para consultarte por WhatsApp. Nunca ve costos, stock exacto ni nada interno.'
                : 'Si más adelante prendés la tienda online, un cliente que escanee el QR va a ver la prenda en tu catálogo (fotos, talles disponibles y precio). Mientras esté apagada, solo le pide iniciar sesión: no ve nada del sistema.'}
            </li>
            <li>
              <strong>Si el QR no se lee</strong> (se mojó, se borró o no tenés impresora), el código impreso grande —por ejemplo <span className="codigo">{ejemplo}</span>— se escribe en Vender o en Productos. Da igual con o sin ceros y con o sin guion.
            </li>
          </ol>
          <h3 style={{ margin: '16px 0 6px' }}>Consejos</h3>
          <ul className="pasos-ayuda">
            <li>No hace falta reimprimir si cambiás el precio y la etiqueta no lo muestra: el QR siempre lleva al precio actual.</li>
            <li>Una etiqueta por prenda ayuda a contar: al hacer inventario, escaneás y ves si coincide con el stock del sistema.</li>
            <li>La cámara del navegador necesita que el sistema esté publicado con https (en la PC de prueba puede no andar; la cámara del propio celular sí lee el QR).</li>
          </ul>
        </Hoja>
      )}

      {confirmarTodo && (
        <Hoja titulo="Etiquetas de todo el stock" onCerrar={() => setConfirmarTodo(null)}>
          <p>
            Son {confirmarTodo.length} productos con {confirmarTodo.reduce((s, m) => s + m.stockTotal, 0)} prendas en stock: una etiqueta por prenda.
            {confirmarTodo.length === 200 && ' (Se toman los primeros 200 productos.)'}
          </p>
          <button
            type="button"
            className="btn btn--primario btn--ancho btn--grande"
            onClick={() => {
              const ids = confirmarTodo.map((m) => m.id);
              setConfirmarTodo(null);
              agregarVarios(ids, 'Agregando todo el stock…');
            }}
          >
            Agregar todo
          </button>
        </Hoja>
      )}
    </>
  );
}
