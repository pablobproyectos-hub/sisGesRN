import { useCatalogo } from '../lib/sesion';

/**
 * Stock de un modelo como grilla: filas = atributo 1 (talle), columnas =
 * atributo 2 (color). Una celda vacía es una combinación que no existe.
 */
export default function GrillaStock({ variantes, onTocar, marcada }) {
  const cat = useCatalogo();
  const a1 = cat.atributo(1);
  const a2 = cat.atributo(2);

  if (!a1 && !a2) {
    const v = variantes[0];
    return v ? <Celda v={v} onTocar={onTocar} marcada={marcada} /> : null;
  }

  const filas = unicos(variantes.map((v) => v.valor1)).sort((a, b) => a.orden - b.orden);
  const columnas = unicos(variantes.map((v) => v.valor2)).sort((a, b) => a.orden - b.orden);
  const buscar = (f, c) => variantes.find((v) => (v.valor1?.id ?? null) === (f?.id ?? null) && (v.valor2?.id ?? null) === (c?.id ?? null));

  return (
    <table className="grilla-stock">
      <thead>
        <tr>
          <th scope="col">
            <span className="sr">{a1?.nombre}</span>
          </th>
          {columnas.map((c) => (
            <th key={c?.id ?? 0} scope="col">
              {c ? c.nombre : ''}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {filas.map((f) => (
          <tr key={f?.id ?? 0}>
            <th scope="row">{f ? f.nombre : '—'}</th>
            {columnas.map((c) => {
              const v = buscar(f, c);
              return <td key={c?.id ?? 0}>{v ? <Celda v={v} onTocar={onTocar} marcada={marcada} /> : <div className="celda celda--nada">·</div>}</td>;
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Celda({ v, onTocar, marcada }) {
  const clase = `celda${v.stock <= 0 ? ' celda--cero' : ''}${marcada === v.id ? ' celda--marcada' : ''}`;
  const texto = `${v.codigo}: ${v.stock}`;
  return onTocar ? (
    <button type="button" className={clase} onClick={() => onTocar(v)} aria-label={texto}>
      {v.stock}
    </button>
  ) : (
    <div className={clase} aria-label={texto}>
      {v.stock}
    </div>
  );
}

function unicos(lista) {
  const vistos = new Map();
  for (const x of lista) vistos.set(x?.id ?? 0, x);
  return [...vistos.values()];
}
