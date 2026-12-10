const { QueryTypes } = require('sequelize');
const { sequelize, Comercio, Caracteristica, OpcionCaracteristica, ValorAtributo } = require('../models');
const { conComercio } = require('../utils/scopeComercio');
const { normalizarCodigo } = require('../utils/codigos');
const { sinAcentos, contienePalabras } = require('../utils/texto');
const { listaIds } = require('../utils/ids');
const { ofertaDe, precioVigente, esNuevo } = require('../utils/precios');
const almacenamiento = require('./almacenamiento');

/**
 * Búsqueda de productos con filtros combinables y cantidad de resultados
 * por opción.
 *
 * Reglas:
 *  - Entre filtros distintos se cumplen TODOS (tipo Y talle Y color Y ...).
 *  - Dentro de tipo, talle o color: CUALQUIERA (M o L).
 *  - Talle y color se miden sobre la MISMA variante y con stock: "M negro"
 *    muestra solo modelos que tengan M negro disponible.
 *  - Características de elección única (Cuello): cualquiera de las elegidas.
 *  - Características de elección múltiple (Detalles): TODAS las elegidas.
 *  - Por defecto, solo lo que tiene stock (conStock=0 muestra todo).
 *
 * Se calcula en memoria sobre los modelos activos del comercio: para un
 * local (cientos o pocos miles de modelos) es instantáneo y permite contar
 * resultados por cada opción. Si un comercio creciera mucho, esto se pasa
 * a SQL sin cambiar la API.
 */

async function cargarDatos(comercioId, nombreOpcion = new Map()) {
  const [modelos, variantes, opcionesModelo, fotos] = await Promise.all([
    sequelize.query(
      `SELECT m.id, m.numero, m.nombre, m."tipoId", m.precio, m."precioOferta", m.genero, m."createdAt", m.ubicacion, t.nombre AS "tipoNombre"
         FROM modelos m JOIN tipos_producto t ON t.id = m."tipoId"
        WHERE m."comercioId" = :comercioId AND m.activo = true`,
      { replacements: { comercioId }, type: QueryTypes.SELECT }
    ),
    sequelize.query(
      `SELECT v.id, v."modeloId", v."valor1Id", v."valor2Id", v.stock, v.codigo, v."codigoBusqueda"
         FROM variantes v WHERE v."comercioId" = :comercioId AND v.activo = true`,
      { replacements: { comercioId }, type: QueryTypes.SELECT }
    ),
    sequelize.query(
      `SELECT mo."modeloId", mo."opcionId" FROM modelo_opciones mo
         JOIN modelos m ON m.id = mo."modeloId" WHERE m."comercioId" = :comercioId`,
      { replacements: { comercioId }, type: QueryTypes.SELECT }
    ),
    sequelize.query(
      `SELECT DISTINCT ON ("modeloId") "modeloId", clave FROM fotos
        WHERE "comercioId" = :comercioId AND tipo = 'foto' ORDER BY "modeloId", orden, id`,
      { replacements: { comercioId }, type: QueryTypes.SELECT }
    ),
  ]);

  const porModelo = new Map(
    modelos.map((m) => [
      m.id,
      { ...m, precio: Number(m.precio), precioOferta: ofertaDe(m), nuevo: esNuevo(m.createdAt), variantes: [], opciones: new Set(), foto: null, texto: sinAcentos(`${m.nombre} ${m.tipoNombre} ${m.ubicacion || ''}`) },
    ])
  );
  for (const v of variantes) porModelo.get(v.modeloId)?.variantes.push(v);
  for (const o of opcionesModelo) porModelo.get(o.modeloId)?.opciones.add(o.opcionId);
  // Las opciones (ej. "Manga larga") también se buscan por palabra.
  for (const m of porModelo.values()) {
    const nombres = [...m.opciones].map((id) => nombreOpcion.get(id)).filter(Boolean);
    if (nombres.length) m.texto += ` ${sinAcentos(nombres.join(' '))}`;
  }
  for (const f of fotos) {
    const m = porModelo.get(f.modeloId);
    if (m) m.foto = almacenamiento.url(f.clave);
  }
  return [...porModelo.values()];
}

function leerFiltros(query) {
  return {
    q: typeof query.q === 'string' ? query.q.trim().slice(0, 60) : '',
    tipos: listaIds(query.tipos),
    v1: listaIds(query.v1),
    v2: listaIds(query.v2),
    opciones: listaIds(query.opciones),
    precioMin: query.precioMin !== undefined && query.precioMin !== '' ? Number(query.precioMin) : null,
    precioMax: query.precioMax !== undefined && query.precioMax !== '' ? Number(query.precioMax) : null,
    conStock: query.conStock !== '0' && query.conStock !== 'false',
    genero: ['mujer', 'hombre'].includes(query.genero) ? query.genero : null,
    novedades: query.novedades === '1',
    ofertas: query.ofertas === '1',
  };
}

/**
 * Interpreta el texto buscado. Si empieza con número se toma como código:
 *  - solo números ("147")  -> todas las variantes del modelo 147.
 *  - con letras ("147MN")  -> esa variante exacta (o varias si el texto es ambiguo).
 * Si no, busca palabras en nombre, tipo y ubicación.
 */
function interpretarTexto(q) {
  if (!q) return null;
  const codigo = normalizarCodigo(q);
  if (/^\d/.test(codigo) && /^[\d\s\-a-zA-Z]+$/.test(q) && !/\s[a-zA-Z]{3,}/.test(q)) {
    if (/^\d+$/.test(codigo)) return { tipo: 'numero', numero: Number(codigo) };
    return { tipo: 'codigo', codigo };
  }
  return { tipo: 'texto', palabras: sinAcentos(q).split(/\s+/).filter(Boolean) };
}

/**
 * Busca y cuenta. `grupoOpcion` = Map(opcionId -> { caracteristicaId, multiple }).
 */
function buscar(modelos, filtros, grupoOpcion) {
  const texto = interpretarTexto(filtros.q);

  // Opciones elegidas agrupadas por característica.
  const gruposElegidos = new Map();
  for (const id of filtros.opciones) {
    const g = grupoOpcion.get(id);
    if (!g) continue;
    if (!gruposElegidos.has(g.caracteristicaId)) gruposElegidos.set(g.caracteristicaId, { multiple: g.multiple, ids: [] });
    gruposElegidos.get(g.caracteristicaId).ids.push(id);
  }

  const varianteSirve = (v, v1, v2) =>
    (v1.length === 0 || v1.includes(v.valor1Id)) && (v2.length === 0 || v2.includes(v.valor2Id)) && (!filtros.conStock || v.stock > 0);

  const pasaTexto = (m) => {
    if (!texto) return true;
    if (texto.tipo === 'numero') return m.numero === texto.numero;
    if (texto.tipo === 'codigo') return m.variantes.some((v) => v.codigoBusqueda === texto.codigo);
    return contienePalabras(m.texto, texto.palabras);
  };
  const pasaPrecio = (m) =>
    (filtros.precioMin === null || m.precio >= filtros.precioMin) && (filtros.precioMax === null || m.precio <= filtros.precioMax);
  const pasaTipo = (m, tipos) => tipos.length === 0 || tipos.includes(m.tipoId);
  const pasaGrupo = (m, g) => (g.multiple ? g.ids.every((id) => m.opciones.has(id)) : g.ids.some((id) => m.opciones.has(id)));
  const pasaOpciones = (m, excepto = null) => {
    for (const [caracId, g] of gruposElegidos) if (caracId !== excepto && !pasaGrupo(m, g)) return false;
    return true;
  };
  const pasaVariantes = (m, v1, v2) => {
    // Buscando un código exacto, la variante buscada es la que tiene que tener stock.
    const candidatas = texto && texto.tipo === 'codigo' ? m.variantes.filter((v) => v.codigoBusqueda === texto.codigo) : m.variantes;
    if (!filtros.conStock && v1.length === 0 && v2.length === 0) return candidatas.length > 0;
    return candidatas.some((v) => varianteSirve(v, v1, v2));
  };

  // Sección de la tienda: las prendas unisex aparecen en mujer y en hombre.
  const pasaSeccion = (m) =>
    (!filtros.genero || m.genero === filtros.genero || m.genero === 'unisex') &&
    (!filtros.novedades || m.nuevo) &&
    (!filtros.ofertas || m.precioOferta !== null);

  // Base: lo que pasa texto, precio y sección (no tiene cantidades por opción).
  const base = modelos.filter((m) => pasaSeccion(m) && pasaTexto(m) && pasaPrecio(m));

  const resultados = base.filter(
    (m) => pasaTipo(m, filtros.tipos) && pasaOpciones(m) && pasaVariantes(m, filtros.v1, filtros.v2)
  );

  // Cantidad de resultados por opción: aplica todos los demás filtros + esa opción.
  const conteos = { tipos: {}, v1: {}, v2: {}, opciones: {} };
  const sumar = (obj, clave) => {
    obj[clave] = (obj[clave] || 0) + 1;
  };
  for (const m of base) {
    const okTipo = pasaTipo(m, filtros.tipos);
    const okOpciones = pasaOpciones(m);
    const okVariantes = pasaVariantes(m, filtros.v1, filtros.v2);

    if (okOpciones && okVariantes) sumar(conteos.tipos, m.tipoId);

    if (okTipo && okOpciones) {
      const v1s = new Set();
      const v2s = new Set();
      for (const v of m.variantes) {
        if (v.valor1Id && varianteSirve(v, [], filtros.v2)) v1s.add(v.valor1Id);
        if (v.valor2Id && varianteSirve(v, filtros.v1, [])) v2s.add(v.valor2Id);
      }
      v1s.forEach((id) => sumar(conteos.v1, id));
      v2s.forEach((id) => sumar(conteos.v2, id));
    }

    if (okTipo && okVariantes) {
      for (const opcionId of m.opciones) {
        const g = grupoOpcion.get(opcionId);
        if (!g) continue;
        if (!pasaOpciones(m, g.caracteristicaId)) continue;
        const elegido = gruposElegidos.get(g.caracteristicaId);
        // En las de elección múltiple, también tiene que tener las ya elegidas del mismo grupo.
        if (elegido && elegido.multiple && !elegido.ids.every((id) => m.opciones.has(id))) continue;
        sumar(conteos.opciones, opcionId);
      }
    }
  }

  return { resultados, conteos, texto };
}

async function buscarModelos(comercioId, query) {
  const filtros = leerFiltros(query);
  const [comercio, caracteristicas, opciones] = await Promise.all([
    Comercio.findByPk(comercioId),
    Caracteristica.findAll({ where: conComercio(comercioId) }),
    OpcionCaracteristica.findAll({ where: conComercio(comercioId) }),
  ]);
  const modelos = await cargarDatos(comercioId, new Map(opciones.map((o) => [o.id, o.nombre])));
  const multiple = new Map(caracteristicas.map((c) => [c.id, c.multiple]));
  const grupoOpcion = new Map(opciones.map((o) => [o.id, { caracteristicaId: o.caracteristicaId, multiple: multiple.get(o.caracteristicaId) }]));

  const { resultados, conteos, texto } = buscar(modelos, filtros, grupoOpcion);
  const orden = { precio_asc: 1, precio_desc: -1 }[query.orden];
  resultados.sort((a, b) => (orden ? orden * (precioVigente(a) - precioVigente(b)) : 0) || b.numero - a.numero);

  const limite = Math.min(Number(query.limite) || 60, 200);
  return {
    total: resultados.length,
    conteos,
    resultados: resultados.slice(0, limite).map((m) => {
      const enFiltro = m.variantes.filter(
        (v) => (filtros.v1.length === 0 || filtros.v1.includes(v.valor1Id)) && (filtros.v2.length === 0 || filtros.v2.includes(v.valor2Id))
      );
      const exacta = texto && texto.tipo === 'codigo' ? m.variantes.find((v) => v.codigoBusqueda === texto.codigo) : null;
      return {
        id: m.id,
        numero: m.numero,
        codigoBase: String(m.numero).padStart(comercio.digitosModelo, '0'),
        nombre: m.nombre,
        tipo: m.tipoNombre,
        precio: m.precio,
        precioOferta: m.precioOferta,
        precioVenta: precioVigente(m),
        genero: m.genero,
        nuevo: m.nuevo,
        ubicacion: m.ubicacion,
        foto: m.foto,
        stockTotal: m.variantes.reduce((s, v) => s + v.stock, 0),
        stockFiltro: enFiltro.reduce((s, v) => s + v.stock, 0),
        varianteBuscada: exacta ? { id: exacta.id, codigo: exacta.codigo, stock: exacta.stock } : null,
      };
    }),
  };
}

/**
 * Resuelve un código escrito o escaneado a sus variantes (puede haber más
 * de una si el texto es ambiguo, ej. "15242N" = 152-42N o 1524-2N).
 */
async function porCodigo(comercioId, texto) {
  const codigo = normalizarCodigo(texto);
  if (!codigo) return [];
  const filas = await sequelize.query(
    `SELECT v.id, v.codigo, v.stock, v."modeloId", v."valor1Id", v."valor2Id", m.nombre, m.precio, m."precioOferta", m.numero,
            (SELECT clave FROM fotos f WHERE f."modeloId" = m.id AND f.tipo = 'foto' ORDER BY orden, id LIMIT 1) AS foto
       FROM variantes v JOIN modelos m ON m.id = v."modeloId"
      WHERE v."comercioId" = :comercioId AND v."codigoBusqueda" = :codigo AND v.activo = true AND m.activo = true`,
    { replacements: { comercioId, codigo }, type: QueryTypes.SELECT }
  );
  if (filas.length === 0) return [];
  const valores = new Map(
    (await ValorAtributo.findAll({ where: conComercio(comercioId) })).map((v) => [v.id, v.nombre])
  );
  return filas.map((f) => ({
    varianteId: f.id,
    codigo: f.codigo,
    stock: f.stock,
    modeloId: f.modeloId,
    nombre: f.nombre,
    precio: precioVigente(f),
    detalle: [valores.get(f.valor1Id), valores.get(f.valor2Id)].filter(Boolean).join(' · '),
    foto: f.foto ? almacenamiento.url(f.foto) : null,
  }));
}

module.exports = { cargarDatos, buscarModelos, porCodigo, buscar, leerFiltros, interpretarTexto };
