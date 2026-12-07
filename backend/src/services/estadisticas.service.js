const { QueryTypes } = require('sequelize');
const { sequelize, Comercio, Cierre, Caja } = require('../models');
const AppError = require('../utils/AppError');
const { conComercio } = require('../utils/scopeComercio');
const { Op } = require('sequelize');

/**
 * Estadísticas de un período (fechas del comercio, en su zona horaria).
 * Las ventas anuladas no cuentan. Los cambios y devoluciones restan.
 * La ganancia es ESTIMADA: usa el costo actual de cada producto.
 */
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const n = (v) => Math.round(Number(v || 0) * 100) / 100;

function validarRango(desde, hasta) {
  if (!FECHA.test(desde || '') || !FECHA.test(hasta || '')) throw AppError.badRequest('Fechas inválidas');
  if (desde > hasta) throw AppError.badRequest('La fecha "desde" es posterior a "hasta"');
  const dias = (Date.parse(hasta) - Date.parse(desde)) / 86400000;
  if (dias > 400) throw AppError.badRequest('Elegí un período de hasta un año');
}

/** Fecha de hoy en la zona horaria del comercio (YYYY-MM-DD). */
function hoyEn(zona) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zona, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

async function zonaDe(comercioId) {
  const c = await Comercio.findByPk(comercioId, { attributes: ['zonaHoraria'] });
  return (c && c.zonaHoraria) || 'America/Argentina/Buenos_Aires';
}

async function calcular(comercioId, desde, hasta, { puedeVerCostos = false, compararDesde, compararHasta } = {}) {
  validarRango(desde, hasta);
  if (compararDesde || compararHasta) validarRango(compararDesde, compararHasta);
  const tz = await zonaDe(comercioId);
  const q = (sql, extra = {}) => sequelize.query(sql, { type: QueryTypes.SELECT, replacements: { comercioId, desde, hasta, tz, ...extra } });
  // Ventas confirmadas del período (filtro reutilizado).
  const enRango = `v."comercioId" = :comercioId AND v."anuladaEn" IS NULL
    AND v."createdAt" >= (CAST(:desde AS date)::timestamp AT TIME ZONE :tz)
    AND v."createdAt" <  ((CAST(:hasta AS date) + 1)::timestamp AT TIME ZONE :tz)`;
  // Importe real de cada renglón (con el descuento de la venta repartido).
  const neto = `vi.subtotal * CASE WHEN vi.cantidad > 0 AND v.subtotal > 0 THEN 1 - (v.descuento - v.recargo) / v.subtotal ELSE 1 END`;

  // Resumen de un período (se usa para el elegido y para el anterior, para comparar).
  const resumenDe = async (d, h) => {
    const [r] = await q(`SELECT COUNT(*) FILTER (WHERE v.total > 0) AS ventas, COUNT(*) FILTER (WHERE v.total <= 0) AS cambios,
        COALESCE(SUM(v.total),0) AS total, COALESCE(SUM(v.descuento),0) AS descuentos
      FROM ventas v WHERE ${enRango}`, { desde: d, hasta: h });
    const [u] = await q(`SELECT COALESCE(SUM(vi.cantidad) FILTER (WHERE vi.cantidad > 0),0) AS vendidas,
        COALESCE(-SUM(vi.cantidad) FILTER (WHERE vi.cantidad < 0),0) AS devueltas,
        COALESCE(SUM(${neto} - CASE WHEN m.costo IS NULL THEN 0 ELSE vi.cantidad * m.costo END),0) AS ganancia,
        COALESCE(SUM(${neto}) FILTER (WHERE m.costo IS NULL),0) AS sin_costo
      FROM venta_items vi JOIN ventas v ON v.id = vi."ventaId"
      JOIN variantes va ON va.id = vi."varianteId" JOIN modelos m ON m.id = va."modeloId"
      WHERE ${enRango}`, { desde: d, hasta: h });
    return [r, u];
  };
  const [resumen, unidades] = await resumenDe(desde, hasta);
  // Período para comparar: el que pide la pantalla (ej. los mismos días del mes pasado)
  // o, si no pide ninguno, los N días justo antes del elegido.
  const dias = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000) + 1;
  const corrido = (f, delta) => new Date(Date.parse(`${f}T12:00:00Z`) + delta * 86400000).toISOString().slice(0, 10);
  const antDesde = compararDesde || corrido(desde, -dias);
  const antHasta = compararHasta || corrido(desde, -1);
  const [resAnt, uniAnt] = await resumenDe(antDesde, antHasta);
  const porMedio = await q(`SELECT mp.nombre AS medio, SUM(p.monto) AS monto, COUNT(DISTINCT v.id) AS ventas
    FROM venta_pagos p JOIN ventas v ON v.id = p."ventaId" JOIN medios_pago mp ON mp.id = p."medioPagoId"
    WHERE ${enRango} GROUP BY mp.nombre, mp.orden ORDER BY SUM(p.monto) DESC`);
  const porDia = await q(`SELECT to_char(v."createdAt" AT TIME ZONE :tz, 'YYYY-MM-DD') AS dia, COUNT(*) FILTER (WHERE v.total > 0) AS ventas, SUM(v.total) AS total
    FROM ventas v WHERE ${enRango} GROUP BY 1 ORDER BY 1`);
  const porDiaItems = await q(`SELECT to_char(v."createdAt" AT TIME ZONE :tz, 'YYYY-MM-DD') AS dia,
      COALESCE(SUM(vi.cantidad),0) AS unidades,
      COALESCE(SUM(${neto} - CASE WHEN m.costo IS NULL THEN 0 ELSE vi.cantidad * m.costo END),0) AS ganancia
    FROM venta_items vi JOIN ventas v ON v.id = vi."ventaId"
    JOIN variantes va ON va.id = vi."varianteId" JOIN modelos m ON m.id = va."modeloId"
    WHERE ${enRango} GROUP BY 1`);
  const itemsDia = new Map(porDiaItems.map((r) => [r.dia, r]));
  const porHora = await q(`SELECT EXTRACT(HOUR FROM v."createdAt" AT TIME ZONE :tz)::int AS hora, COUNT(*) AS ventas, SUM(v.total) AS total
    FROM ventas v WHERE ${enRango} AND v.total > 0 GROUP BY 1 ORDER BY 1`);
  const porDiaSemana = await q(`SELECT EXTRACT(ISODOW FROM v."createdAt" AT TIME ZONE :tz)::int AS dia, COUNT(*) AS ventas, SUM(v.total) AS total
    FROM ventas v WHERE ${enRango} GROUP BY 1 ORDER BY 1`);
  const top = await q(`SELECT m.id, m.numero, m.nombre, SUM(vi.cantidad) AS unidades, SUM(${neto}) AS monto
    FROM venta_items vi JOIN ventas v ON v.id = vi."ventaId"
    JOIN variantes va ON va.id = vi."varianteId" JOIN modelos m ON m.id = va."modeloId"
    WHERE ${enRango} GROUP BY m.id ORDER BY SUM(vi.cantidad) DESC, SUM(${neto}) DESC LIMIT 15`);
  const agrupar = (join, campo) =>
    q(`SELECT ${campo} AS nombre, SUM(vi.cantidad) AS unidades, SUM(${neto}) AS monto
      FROM venta_items vi JOIN ventas v ON v.id = vi."ventaId"
      JOIN variantes va ON va.id = vi."varianteId" JOIN modelos m ON m.id = va."modeloId" ${join}
      WHERE ${enRango} GROUP BY 1 HAVING SUM(vi.cantidad) <> 0 ORDER BY SUM(vi.cantidad) DESC LIMIT 20`);
  const porTipo = await agrupar('LEFT JOIN tipos_producto t ON t.id = m."tipoId"', `COALESCE(t.nombre, 'Sin tipo')`);
  const porValor1 = await agrupar('JOIN valores_atributo a ON a.id = va."valor1Id"', 'a.nombre');
  const porValor2 = await agrupar('JOIN valores_atributo a ON a.id = va."valor2Id"', 'a.nombre');
  const porVendedor = await q(`SELECT COALESCE(u.nombre, '—') AS nombre, COUNT(*) AS ventas, SUM(v.total) AS total
    FROM ventas v LEFT JOIN usuarios u ON u.id = v."usuarioId" WHERE ${enRango} GROUP BY 1 ORDER BY SUM(v.total) DESC`);

  // Plata que entró o salió fuera de las ventas (gastos, retiros, pagos a proveedores...).
  const dinero = await q(`SELECT d.tipo, d.concepto, SUM(d.monto) AS monto, COUNT(*) AS cantidad
    FROM movimientos_dinero d
    WHERE d."comercioId" = :comercioId AND d."ventaId" IS NULL
      AND d."createdAt" >= (CAST(:desde AS date)::timestamp AT TIME ZONE :tz)
      AND d."createdAt" <  ((CAST(:hasta AS date) + 1)::timestamp AT TIME ZONE :tz)
    GROUP BY d.tipo, d.concepto ORDER BY SUM(d.monto) DESC`);
  const [compras] = await q(`SELECT COUNT(*) AS cantidad, COALESCE(SUM(c.total),0) AS total,
      COALESCE((SELECT SUM(ci.cantidad) FROM compra_items ci JOIN compras c2 ON c2.id = ci."compraId"
        WHERE c2."comercioId" = :comercioId
          AND c2."createdAt" >= (CAST(:desde AS date)::timestamp AT TIME ZONE :tz)
          AND c2."createdAt" <  ((CAST(:hasta AS date) + 1)::timestamp AT TIME ZONE :tz)),0) AS unidades
    FROM compras c WHERE c."comercioId" = :comercioId
      AND c."createdAt" >= (CAST(:desde AS date)::timestamp AT TIME ZONE :tz)
      AND c."createdAt" <  ((CAST(:hasta AS date) + 1)::timestamp AT TIME ZONE :tz)`);

  const total = n(resumen.total);
  const cantidadVentas = Number(resumen.ventas);
  const ingresos = dinero.filter((d) => d.tipo === 'ingreso');
  const egresos = dinero.filter((d) => d.tipo === 'egreso');
  const fila = (r) => ({ nombre: r.nombre, unidades: Number(r.unidades), monto: n(r.monto) });

  return {
    desde,
    hasta,
    ventas: {
      cantidad: cantidadVentas,
      cambios: Number(resumen.cambios),
      total,
      descuentos: n(resumen.descuentos),
      ticketPromedio: cantidadVentas ? n(total / cantidadVentas) : 0,
      unidadesVendidas: Number(unidades.vendidas),
      unidadesDevueltas: Number(unidades.devueltas),
    },
    ganancia: puedeVerCostos ? { estimada: n(unidades.ganancia), ventasSinCosto: n(unidades.sin_costo) } : null,
    anterior: {
      desde: antDesde,
      hasta: antHasta,
      total: n(resAnt.total),
      cantidad: Number(resAnt.ventas),
      ticketPromedio: Number(resAnt.ventas) ? n(resAnt.total / resAnt.ventas) : 0,
      unidadesVendidas: Number(uniAnt.vendidas),
      ganancia: puedeVerCostos ? n(uniAnt.ganancia) : null,
    },
    porMedio: porMedio.map((r) => ({ medio: r.medio, monto: n(r.monto), ventas: Number(r.ventas) })),
    porDia: porDia.map((r) => {
      const it = itemsDia.get(r.dia);
      return {
        dia: r.dia,
        ventas: Number(r.ventas),
        total: n(r.total),
        unidades: it ? Number(it.unidades) : 0,
        ...(puedeVerCostos ? { ganancia: it ? n(it.ganancia) : 0 } : {}),
      };
    }),
    porHora: porHora.map((r) => ({ hora: r.hora, ventas: Number(r.ventas), total: n(r.total) })),
    porDiaSemana: porDiaSemana.map((r) => ({ dia: r.dia, ventas: Number(r.ventas), total: n(r.total) })),
    top: top.map((r) => ({ id: r.id, numero: r.numero, nombre: r.nombre, unidades: Number(r.unidades), monto: n(r.monto) })),
    porTipo: porTipo.map(fila),
    porValor1: porValor1.map(fila),
    porValor2: porValor2.map(fila),
    porVendedor: porVendedor.map((r) => ({ nombre: r.nombre, ventas: Number(r.ventas), total: n(r.total) })),
    dinero: {
      ingresos: ingresos.map((d) => ({ concepto: d.concepto, monto: n(d.monto), cantidad: Number(d.cantidad) })),
      egresos: egresos.map((d) => ({ concepto: d.concepto, monto: n(d.monto), cantidad: Number(d.cantidad) })),
      totalIngresos: n(ingresos.reduce((s, d) => s + Number(d.monto), 0)),
      totalEgresos: n(egresos.reduce((s, d) => s + Number(d.monto), 0)),
    },
    compras: { cantidad: Number(compras.cantidad), total: n(compras.total), unidades: Number(compras.unidades) },
  };
}

/** Foto del stock de hoy: cuánto vale, qué reponer y qué no se mueve. */
async function stock(comercioId, { puedeVerCostos = false } = {}) {
  const q = (sql) => sequelize.query(sql, { type: QueryTypes.SELECT, replacements: { comercioId } });
  const [valor] = await q(`SELECT COALESCE(SUM(va.stock),0) AS unidades, COUNT(DISTINCT m.id) FILTER (WHERE va.stock > 0) AS modelos,
      COALESCE(SUM(va.stock * m.precio),0) AS a_precio_venta,
      COALESCE(SUM(va.stock * m.costo),0) AS a_costo, COALESCE(SUM(va.stock) FILTER (WHERE m.costo IS NULL),0) AS sin_costo
    FROM variantes va JOIN modelos m ON m.id = va."modeloId"
    WHERE va."comercioId" = :comercioId AND va.activo AND m.activo AND va.stock > 0`);
  // Se vendieron en los últimos 30 días (descontando devoluciones y anuladas) y quedan 0 o 1.
  const reponer = await q(`SELECT va.id, va.codigo, va.stock, m.id AS "modeloId", m.nombre, SUM(-ms.cantidad) AS vendidas
    FROM movimientos_stock ms JOIN variantes va ON va.id = ms."varianteId" JOIN modelos m ON m.id = va."modeloId"
    WHERE ms."comercioId" = :comercioId AND ms.tipo IN ('venta', 'devolucion', 'anulacion') AND ms."createdAt" > now() - interval '30 days'
      AND va.stock <= 1 AND va.activo AND m.activo
    GROUP BY va.id, m.id HAVING SUM(-ms.cantidad) > 0 ORDER BY SUM(-ms.cantidad) DESC, va.stock ASC LIMIT 30`);
  // Con stock, cargados hace más de 60 días y sin ventas en 60 días.
  const quietos = await q(`SELECT m.id, m.numero, m.nombre, SUM(va.stock) AS stock, MAX(ult.fecha) AS "ultimaVenta"
    FROM modelos m JOIN variantes va ON va."modeloId" = m.id
    LEFT JOIN LATERAL (SELECT MAX(ms."createdAt") AS fecha FROM movimientos_stock ms WHERE ms."varianteId" = va.id AND ms.tipo = 'venta') ult ON true
    WHERE m."comercioId" = :comercioId AND m.activo AND va.activo AND m."createdAt" < now() - interval '60 days'
    GROUP BY m.id HAVING SUM(va.stock) > 0 AND (MAX(ult.fecha) IS NULL OR MAX(ult.fecha) < now() - interval '60 days')
    ORDER BY SUM(va.stock) DESC LIMIT 30`);
  return {
    unidades: Number(valor.unidades),
    modelos: Number(valor.modelos),
    valorVenta: n(valor.a_precio_venta),
    valorCosto: puedeVerCostos ? n(valor.a_costo) : null,
    unidadesSinCosto: puedeVerCostos ? Number(valor.sin_costo) : null,
    reponer: reponer.map((r) => ({ varianteId: r.id, codigo: r.codigo, stock: r.stock, modeloId: r.modeloId, nombre: r.nombre, vendidas: Number(r.vendidas) })),
    sinMovimiento: quietos.map((r) => ({ id: r.id, numero: r.numero, nombre: r.nombre, stock: Number(r.stock), ultimaVenta: r.ultimaVenta })),
  };
}

// --- Cierres semanales y mensuales -----------------------------------------------------
function sumarDias(fecha, dias) {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** Semana (lunes a domingo) o mes que contiene la fecha. */
function periodo(tipo, fecha) {
  if (!FECHA.test(fecha || '')) throw AppError.badRequest('Fecha inválida');
  if (tipo === 'semanal') {
    const dow = new Date(`${fecha}T12:00:00Z`).getUTCDay() || 7; // 1 = lunes
    const desde = sumarDias(fecha, 1 - dow);
    return { desde, hasta: sumarDias(desde, 6) };
  }
  if (tipo === 'mensual') {
    const desde = `${fecha.slice(0, 7)}-01`;
    const [a, m] = fecha.slice(0, 7).split('-').map(Number);
    const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
    return { desde, hasta: `${fecha.slice(0, 7)}-${String(ultimo).padStart(2, '0')}` };
  }
  throw AppError.badRequest('El cierre es semanal o mensual');
}

/** Genera (o vuelve a generar) el cierre: guarda una foto de los números del período. */
async function generarCierre(comercioId, usuarioId, { tipo, fecha }) {
  const tz = await zonaDe(comercioId);
  const { desde, hasta } = periodo(tipo, fecha || hoyEn(tz));
  const datos = await calcular(comercioId, desde, hasta, { puedeVerCostos: true });
  const cajas = await Caja.findAll({
    where: conComercio(comercioId, { cerradaEn: { [Op.gte]: new Date(`${sumarDias(desde, -1)}T00:00:00Z`), [Op.lt]: new Date(`${sumarDias(hasta, 2)}T00:00:00Z`) } }),
    attributes: ['cerradaEn', 'diferencia'],
  });
  const enPeriodo = cajas.filter((c) => {
    const dia = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(c.cerradaEn);
    return dia >= desde && dia <= hasta;
  });
  datos.cajas = { cerradas: enPeriodo.length, diferencia: n(enPeriodo.reduce((s, c) => s + Number(c.diferencia || 0), 0)) };
  datos.stock = await stock(comercioId, { puedeVerCostos: true });
  delete datos.stock.reponer;
  delete datos.stock.sinMovimiento;
  datos.completo = hasta < hoyEn(tz);

  const existente = await Cierre.findOne({ where: conComercio(comercioId, { tipo, desde }) });
  if (existente) await existente.update({ hasta, datos, usuarioId });
  else await Cierre.create({ comercioId, tipo, desde, hasta, datos, usuarioId });
  return { tipo, desde, hasta, datos };
}

async function cierres(comercioId, { puedeVerCostos = false } = {}) {
  const filas = await Cierre.findAll({ where: conComercio(comercioId), order: [['desde', 'DESC'], ['tipo', 'ASC']], limit: 60 });
  return filas.map((c) => {
    const datos = { ...c.datos };
    if (!puedeVerCostos) {
      datos.ganancia = null;
      if (datos.stock) datos.stock = { ...datos.stock, valorCosto: null, unidadesSinCosto: null };
    }
    return { id: c.id, tipo: c.tipo, desde: c.desde, hasta: c.hasta, actualizado: c.updatedAt, datos };
  });
}

/** Cómo va el día, para la pantalla de inicio: ventas de hoy y de ayer a esta hora. */
async function delDia(comercioId) {
  const tz = await zonaDe(comercioId);
  const [r] = await sequelize.query(
    `SELECT
       COUNT(*) FILTER (WHERE v.total > 0 AND v."createdAt" >= (CAST(:hoy AS date)::timestamp AT TIME ZONE :tz)) AS ventas,
       COALESCE(SUM(v.total) FILTER (WHERE v."createdAt" >= (CAST(:hoy AS date)::timestamp AT TIME ZONE :tz)), 0) AS total,
       COALESCE(SUM(v.total) FILTER (WHERE v."createdAt" < NOW() - INTERVAL '1 day'), 0) AS ayer
     FROM ventas v
     WHERE v."comercioId" = :comercioId AND v."anuladaEn" IS NULL
       AND v."createdAt" >= ((CAST(:hoy AS date) - 1)::timestamp AT TIME ZONE :tz)`,
    { type: QueryTypes.SELECT, replacements: { comercioId, tz, hoy: hoyEn(tz) } }
  );
  return { ventas: Number(r.ventas), total: n(r.total), ayerAEstaHora: n(r.ayer) };
}

module.exports = { calcular, stock, generarCierre, cierres, periodo, hoyEn, zonaDe, delDia };
