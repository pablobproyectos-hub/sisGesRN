import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { Barra } from '../components/Layout';
import { Aviso, Chip, Paso } from '../components/Comunes';
import { IconoBasura, IconoBuscar, IconoImprimir } from '../components/Iconos';

/**
 * Hoja A4 de etiquetas con QR para imprimir en una impresora común y
 * recortar (3 × 8 = 24 por hoja). El QR lleva a la ficha del producto; el
 * código va grande para poder escribirlo a mano o buscarlo.
 */
const POR_HOJA = 24;

export default function Etiquetas() {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const [items, setItems] = useState([]); // { varianteId, codigo, nombre, detalle, precio, cantidad }
  const [conPrecio, setConPrecio] = useState(true);
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState(null);
  const [error, setError] = useState(null);

  // Agrega todas las variantes de un modelo (cantidad = stock) o una sola.
  const agregarModelo = async (modeloId, soloVarianteId = null) => {
    try {
      const f = await api(`/modelos/${modeloId}`);
      const nuevas = f.variantes
        .filter((v) => (soloVarianteId ? v.id === soloVarianteId : true))
        .map((v) => ({
          varianteId: v.id,
          codigo: v.codigo,
          nombre: f.nombre,
          detalle: [v.valor1?.nombre, v.valor2?.nombre].filter(Boolean).join(' · '),
          precio: f.precio,
          cantidad: soloVarianteId ? 1 : Math.max(v.stock, 0),
        }));
      setItems((lista) => {
        const ya = new Set(lista.map((i) => i.varianteId));
        return [...lista, ...nuevas.filter((n) => !ya.has(n.varianteId))];
      });
      setResultados(null);
      setTexto('');
    } catch (e) {
      setError(e.message);
    }
  };

  useEffect(() => {
    const modelo = Number(params.get('modelo'));
    if (modelo) agregarModelo(modelo, Number(params.get('variante')) || null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const buscar = async (e) => {
    e.preventDefault();
    setError(null);
    if (!texto.trim()) return;
    try {
      const r = await api('/modelos', { query: { q: texto.trim(), conStock: '0', limite: 20 } });
      setResultados(r.resultados);
    } catch (err) {
      setError(err.message);
    }
  };

  const etiquetas = useMemo(() => items.flatMap((i) => Array.from({ length: i.cantidad }, () => i)), [items]);
  const hojas = [];
  for (let i = 0; i < etiquetas.length; i += POR_HOJA) hojas.push(etiquetas.slice(i, i + POR_HOJA));
  const urlQr = (codigo) => `${window.location.origin}/c/${slug}/p/${encodeURIComponent(codigo)}`;

  return (
    <>
      <div className="no-imprimir">
        <Barra titulo="Etiquetas" />
        <main className="contenido" style={{ paddingTop: 14 }}>
          <form className="buscador" onSubmit={buscar}>
            <IconoBuscar />
            <input className="input" type="search" placeholder="Agregar producto (código o nombre)" aria-label="Agregar producto" value={texto} onChange={(e) => setTexto(e.target.value)} enterKeyHint="search" />
          </form>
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
                  </div>
                  <button type="button" className="btn btn--chico" onClick={() => agregarModelo(m.id, m.varianteBuscada?.id || null)}>
                    Agregar
                  </button>
                </li>
              ))}
            </ul>
          )}

          {items.length === 0 ? (
            <div className="vacio">
              <p>Agregá productos para armar la hoja.</p>
              <p className="muy-tenue">Por defecto se imprime una etiqueta por cada prenda en stock. Si no tenés impresora, alcanza con escribir el código a mano (ej. 0147-MN).</p>
            </div>
          ) : (
            <>
              <ul className="lista" style={{ marginTop: 10 }}>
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
              <div className="chips" style={{ margin: '12px 0' }}>
                <Chip activo={conPrecio} onClick={() => setConPrecio(!conPrecio)}>
                  Con precio
                </Chip>
              </div>
              <div className="botonera">
                <button type="button" className="btn" onClick={() => setItems([])}>
                  Vaciar
                </button>
                <button type="button" className="btn btn--primario" disabled={etiquetas.length === 0} onClick={() => window.print()}>
                  <IconoImprimir /> Imprimir {etiquetas.length} ({hojas.length} {hojas.length === 1 ? 'hoja' : 'hojas'})
                </button>
              </div>
              <p className="muy-tenue" style={{ marginTop: 8 }}>
                Al imprimir, elegí tamaño A4, escala 100% y sin márgenes extra.
              </p>
              <h2 style={{ margin: '20px 0 8px' }}>Vista previa</h2>
            </>
          )}
        </main>
      </div>

      <div className="hojas-a4">
        {hojas.map((hoja, n) => (
          <div className="a4" key={n}>
            {hoja.map((e, k) => (
              <div className="etq" key={k}>
                <QRCodeSVG value={urlQr(e.codigo)} size={256} level="M" className="etq__qr" />
                <div className="etq__texto">
                  <div className="etq__codigo">{e.codigo}</div>
                  <div className="etq__detalle">{e.detalle}</div>
                  <div className="etq__nombre">{e.nombre}</div>
                  {conPrecio && <div className="etq__precio">{plata(e.precio)}</div>}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}
