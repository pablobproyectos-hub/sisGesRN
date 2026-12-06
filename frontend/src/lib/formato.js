const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 });

export const plata = (n) => pesos.format(Number(n) || 0);

export function fechaHora(iso) {
  const d = new Date(iso);
  return d.toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/** "0147-MN" -> "147MN" (igual que el backend), para comparar códigos. */
export function normalizarCodigo(texto) {
  return String(texto || '')
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/^0+(?=\d)/, '');
}

export const TIPOS_MOVIMIENTO = { carga: 'Carga', compra: 'Compra', venta: 'Venta', devolucion: 'Devolución', ajuste: 'Ajuste', anulacion: 'Venta anulada' };

/** Fecha local YYYY-MM-DD (para filtros de fechas). */
export function fechaISO(d = new Date()) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function fechaCorta(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split('-');
  return `${d}/${m}${a !== String(new Date().getFullYear()) ? `/${a.slice(2)}` : ''}`;
}

/** Plural simple en castellano: Talle -> Talles, Color -> Colores. */
export const plural = (palabra) => (/[aeiouáéó]$/i.test(palabra) ? `${palabra}s` : `${palabra}es`);
