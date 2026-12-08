import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useParams } from '../lib/ruta';
import { api } from '../lib/api';
import { Barra } from '../components/Layout';
import { Aviso } from '../components/Comunes';

/** Destino del QR de la etiqueta: /c/:slug/p/0147-MN -> ficha del producto con esa casilla marcada. */
export default function PorCodigo() {
  const { slug, codigo } = useParams();
  const [res, setRes] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api(`/variantes/codigo/${encodeURIComponent(codigo)}`).then(setRes).catch((e) => setError(e.message));
  }, [codigo]);

  if (res && res.length === 1) return <Navigate to={`/panel/m/${res[0].modeloId}?v=${res[0].varianteId}`} replace />;
  return (
    <>
      <Barra titulo={codigo} atras={`/panel`} />
      <main className="contenido" style={{ paddingTop: 14 }}>
        <Aviso>{error}</Aviso>
        {!res && !error && <div className="cargando">Buscando…</div>}
        {res && res.length === 0 && <Aviso tipo="info">No encontramos el código {codigo}. Puede que el producto esté oculto.</Aviso>}
        {res && res.length > 1 && (
          <ul className="lista">
            {res.map((r) => (
              <li key={r.varianteId}>
                <Link className="btn btn--ancho" to={`/panel/m/${r.modeloId}?v=${r.varianteId}`}>
                  {r.codigo} · {r.detalle}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
