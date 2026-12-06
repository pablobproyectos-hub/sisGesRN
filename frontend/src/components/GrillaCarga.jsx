import { useCatalogo } from '../lib/sesion';
import { plural } from '../lib/formato';
import { Chip, Paso } from './Comunes';

/**
 * Carga de cantidades en una grilla talle × color. Primero se tocan los
 * talles y colores que hay; después se escriben las cantidades.
 *
 * valor = { v1: [ids], v2: [ids], cantidades: { 'v1-v2': n } }
 * onCambiar = el setState del padre (recibe una función).
 */
export const claveCelda = (v1, v2) => `${v1 || 0}-${v2 || 0}`;

export default function GrillaCarga({ valor, onCambiar }) {
  const cat = useCatalogo();
  const a1 = cat.atributo(1);
  const a2 = cat.atributo(2);
  const { v1, v2, cantidades } = valor;

  // onCambiar recibe una función (como setState): dos toques seguidos no se pisan.
  const alternar = (clave, id) =>
    onCambiar((prev) => ({ ...prev, [clave]: prev[clave].includes(id) ? prev[clave].filter((x) => x !== id) : [...prev[clave], id] }));
  const fijar = (f, c, n) => onCambiar((prev) => ({ ...prev, cantidades: { ...prev.cantidades, [claveCelda(f, c)]: n } }));

  if (!a1 && !a2) {
    return (
      <label className="campo">
        <span>Cantidad</span>
        <Paso valor={cantidades[claveCelda()] || 0} onCambiar={(n) => fijar(null, null, n)} etiqueta="Cantidad" />
      </label>
    );
  }

  const ordenar = (atr, ids) => atr.valores.filter((x) => ids.includes(x.id));
  const filas = a1 ? ordenar(a1, v1) : [null];
  const columnas = a2 ? ordenar(a2, v2) : [null];
  const total = Object.entries(cantidades)
    .filter(([k]) => {
      const [f, c] = k.split('-').map(Number);
      return (!a1 || v1.includes(f)) && (!a2 || v2.includes(c));
    })
    .reduce((s, [, n]) => s + (Number(n) || 0), 0);

  return (
    <div>
      {a1 && (
        <div className="campo">
          <span>{plural(a1.nombre)}</span>
          <div className="chips">
            {a1.valores.filter((x) => x.activo).map((x) => (
              <Chip key={x.id} activo={v1.includes(x.id)} onClick={() => alternar('v1', x.id)}>
                {x.nombre}
              </Chip>
            ))}
          </div>
        </div>
      )}
      {a2 && (
        <div className="campo">
          <span>{plural(a2.nombre)}</span>
          <div className="chips">
            {a2.valores.filter((x) => x.activo).map((x) => (
              <Chip key={x.id} activo={v2.includes(x.id)} onClick={() => alternar('v2', x.id)} muestra={x.colorHex}>
                {x.nombre}
              </Chip>
            ))}
          </div>
        </div>
      )}

      {filas.length > 0 && columnas.length > 0 && (filas[0] || columnas[0]) ? (
        <>
          <table className="grilla-stock" style={{ marginTop: 4 }}>
            <thead>
              <tr>
                <th scope="col">
                  <span className="sr">{a1?.nombre}</span>
                </th>
                {columnas.map((c) => (
                  <th key={c?.id ?? 0} scope="col">
                    {c?.nombre}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f?.id ?? 0}>
                  <th scope="row">{f?.nombre}</th>
                  {columnas.map((c) => (
                    <td key={c?.id ?? 0}>
                      <Paso
                        valor={cantidades[claveCelda(f?.id, c?.id)] || 0}
                        onCambiar={(n) => fijar(f?.id, c?.id, n)}
                        etiqueta={[f?.nombre, c?.nombre].filter(Boolean).join(' ')}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muy-tenue" style={{ textAlign: 'right', margin: '6px 0 0' }}>
            Total: {total} {total === 1 ? 'prenda' : 'prendas'}
          </p>
        </>
      ) : (
        <p className="muy-tenue">Tocá {[a1?.nombre, a2?.nombre].filter(Boolean).join(' y ').toLowerCase()} para armar la grilla.</p>
      )}
    </div>
  );
}

/** Pasa la grilla a la lista que espera la API. Con `incluirCeros` manda también las celdas vacías (crea la combinación). */
export function grillaAPedido(valor, cat, { incluirCeros = false } = {}) {
  const a1 = cat.atributo(1);
  const a2 = cat.atributo(2);
  if (!a1 && !a2) return [{ cantidad: valor.cantidades[claveCelda()] || 0 }];
  const filas = a1 ? valor.v1 : [null];
  const columnas = a2 ? valor.v2 : [null];
  const lista = [];
  for (const f of filas) {
    for (const c of columnas) {
      const cantidad = Number(valor.cantidades[claveCelda(f, c)]) || 0;
      if (cantidad > 0 || incluirCeros) lista.push({ valor1Id: f, valor2Id: c, cantidad });
    }
  }
  return lista;
}
