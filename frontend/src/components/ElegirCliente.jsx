import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { plata } from '../lib/formato';
import { Aviso } from './Comunes';
import { IconoBuscar, IconoCerrar } from './Iconos';

/**
 * Buscador de clientes para anotar una venta en la cuenta corriente.
 * Si no existe, se da de alta ahí mismo (nombre y, si lo tienen, teléfono y DNI).
 */
export default function ElegirCliente({ cliente, onElegir, iniciarNuevo = false, sugerido }) {
  const [texto, setTexto] = useState('');
  const [resultados, setResultados] = useState(null);
  const [nuevo, setNuevo] = useState(iniciarNuevo ? { nombre: '', telefono: '', dni: '', ...sugerido } : null); // { nombre, telefono, dni }
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (cliente) return undefined;
    const t = setTimeout(() => {
      api('/clientes', { query: { buscar: texto.trim(), orden: 'nombre' } })
        .then((r) => setResultados(r.clientes.slice(0, 8)))
        .catch((e) => setError(e.message));
    }, 250);
    return () => clearTimeout(t);
  }, [texto, cliente]);

  if (cliente) {
    return (
      <div className="tarjeta" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <strong className="una-linea" style={{ display: 'block' }}>
            {cliente.nombre}
          </strong>
          <span className="muy-tenue">{cliente.saldo > 0 ? `Ya debe ${plata(cliente.saldo)}` : 'No debe nada'}</span>
        </div>
        <button type="button" className="btn btn--chico" onClick={() => onElegir(null)}>
          Cambiar
        </button>
      </div>
    );
  }

  if (nuevo) {
    const campo = (clave, etiqueta, props = {}) => (
      <label className="campo" style={{ marginBottom: 8 }}>
        <span>{etiqueta}</span>
        <input className="input" value={nuevo[clave]} onChange={(e) => setNuevo({ ...nuevo, [clave]: e.target.value })} {...props} />
      </label>
    );
    return (
      <div className="tarjeta" style={{ padding: '10px 14px' }}>
        <strong>Cliente nuevo</strong>
        {campo('nombre', 'Nombre y apellido', { maxLength: 100, autoFocus: true })}
        {campo('telefono', 'Teléfono (opcional)', { maxLength: 40, inputMode: 'tel' })}
        {campo('dni', 'DNI (opcional)', { maxLength: 15, inputMode: 'numeric' })}
        <Aviso>{error}</Aviso>
        <div className="botonera">
          <button type="button" className="btn" onClick={() => setNuevo(null)} disabled={guardando}>
            Volver
          </button>
          <button
            type="button"
            className="btn btn--primario"
            disabled={!nuevo.nombre.trim() || guardando}
            onClick={async () => {
              setGuardando(true);
              setError(null);
              try {
                const c = await api('/clientes', { metodo: 'POST', datos: nuevo });
                setNuevo(null);
                onElegir(c);
              } catch (e) {
                setError(e.message);
              } finally {
                setGuardando(false);
              }
            }}
          >
            {guardando ? 'Guardando…' : 'Guardar cliente'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="buscador">
        <IconoBuscar />
        <input className="input" placeholder="Buscar cliente por nombre, DNI o teléfono" aria-label="Buscar cliente" value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" />
        {texto && (
          <button type="button" className="icono-btn" aria-label="Borrar búsqueda" onClick={() => setTexto('')}>
            <IconoCerrar />
          </button>
        )}
      </div>
      <Aviso>{error}</Aviso>
      <ul className="lista" style={{ marginTop: 4 }}>
        {(resultados || []).map((c) => (
          <li key={c.id} style={{ padding: 0 }}>
            <button type="button" className="fila-boton" style={{ padding: '10px 4px' }} onClick={() => onElegir(c)}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="una-linea">{c.nombre}</div>
                {(c.dni || c.telefono) && <div className="muy-tenue una-linea">{[c.dni && `DNI ${c.dni}`, c.telefono].filter(Boolean).join(' · ')}</div>}
              </div>
              {c.saldo > 0 && <span className="num texto-error">{plata(c.saldo)}</span>}
            </button>
          </li>
        ))}
        {resultados && resultados.length === 0 && <li className="muy-tenue">{texto ? 'No encontramos ese cliente.' : 'Todavía no hay clientes.'}</li>}
      </ul>
      <button type="button" className="btn btn--ancho" style={{ marginTop: 6 }} onClick={() => setNuevo({ nombre: texto.trim(), telefono: '', dni: '' })}>
        + Cliente nuevo{texto.trim() ? `: ${texto.trim()}` : ''}
      </button>
    </div>
  );
}
