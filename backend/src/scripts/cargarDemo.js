/**
 * Datos de ejemplo para mostrar la demo: un comercio "Local Demo" de ropa
 * blanca y negra con su catálogo y ~18 modelos inventados.
 *
 *   npm run demo
 *
 * Borra y vuelve a crear SOLO el comercio "local-demo" (no toca otros).
 * Ingreso: http://localhost:5173/c/local-demo  —  usuario y contraseña abajo.
 */
const fs = require('fs');
const path = require('path');
const { FOTOS_DIR } = require('../services/almacenamiento');
const { sequelize, Comercio, TipoProducto, Caracteristica, OpcionCaracteristica, TipoCaracteristica, ValorAtributo, Foto, Modelo } = require('../models');
const { ejecutarMigraciones } = require('../db/migrar');
const { crearComercio } = require('../services/comercios.service');
const modelosService = require('../services/modelos.service');

const SLUG = 'local-demo';
const ADMIN = { nombre: 'Administración', email: 'admin@local-demo.test', password: 'demo-local-2026' };

async function borrarComercio(slug) {
  const comercio = await Comercio.findOne({ where: { slug } });
  if (!comercio) return;
  const c = { replacements: { id: comercio.id } };
  const tablas = ['movimientos_stock', 'venta_items', 'ventas', 'fotos', 'variantes', 'modelo_opciones', 'modelos', 'tipo_caracteristicas', 'opciones_caracteristica', 'caracteristicas', 'tipos_producto', 'valores_atributo', 'usuarios', 'roles', 'comercio_funcionalidades'];
  await sequelize.transaction(async (transaction) => {
    for (const t of tablas) {
      const where =
        t === 'venta_items'
          ? `"ventaId" IN (SELECT id FROM ventas WHERE "comercioId" = :id)`
          : t === 'modelo_opciones'
            ? `"modeloId" IN (SELECT id FROM modelos WHERE "comercioId" = :id)`
            : t === 'tipo_caracteristicas'
              ? `"tipoId" IN (SELECT id FROM tipos_producto WHERE "comercioId" = :id)`
              : `"comercioId" = :id`;
      await sequelize.query(`DELETE FROM ${t} WHERE ${where}`, { ...c, transaction });
    }
    await sequelize.query('DELETE FROM comercios WHERE id = :id', { ...c, transaction });
  });
  // Fotos subidas a mano durante pruebas de la demo.
  await fs.promises.rm(path.join(FOTOS_DIR, comercio.id), { recursive: true, force: true });
}

async function main() {
  await ejecutarMigraciones();
  await borrarComercio(SLUG);

  const { comercio, usuario } = await crearComercio({
    nombre: 'Local Demo',
    slug: SLUG,
    rubro: 'Indumentaria',
    atributo1Nombre: 'Talle',
    atributo2Nombre: 'Color',
    admin: ADMIN,
  });
  const cid = comercio.id;

  // --- Talles y colores -------------------------------------------------------------
  const talles = {};
  for (const [i, t] of ['XS', 'S', 'M', 'L', 'XL', '36', '38', '40', '42', '44'].entries()) {
    talles[t] = await ValorAtributo.create({ comercioId: cid, atributo: 1, nombre: t, codigo: t, orden: i });
  }
  const colores = {
    negro: await ValorAtributo.create({ comercioId: cid, atributo: 2, nombre: 'Negro', codigo: 'N', colorHex: '#1d1d1f', orden: 0 }),
    blanco: await ValorAtributo.create({ comercioId: cid, atributo: 2, nombre: 'Blanco', codigo: 'B', colorHex: '#fbfaf8', orden: 1 }),
  };

  // --- Características (configurables desde la app) -------------------------------------
  const car = {};
  const ops = {};
  const caracteristicas = [
    ['cuello', 'Cuello', false, ['Cuello redondo', 'Cuello V', 'Cuello alto', 'Escote bote']],
    ['manga', 'Manga', false, ['Sin mangas', 'Manga corta', 'Manga 3/4', 'Manga larga']],
    ['calce', 'Calce', false, ['Calce oversize', 'Calce regular', 'Calce ajustado']],
    ['tiro', 'Tiro', false, ['Tiro alto', 'Tiro medio']],
    ['largo', 'Largo', false, ['Corto', 'Midi', 'Largo']],
    ['detalles', 'Detalles', true, ['Con brillos', 'Con flecos', 'Con botones', 'Con roturas', 'Con bolsillos', 'Con capucha', 'Con cierre']],
    ['tela', 'Tela', false, ['Algodón', 'Lino', 'Jean', 'Frisa', 'Morley', 'Satén']],
  ];
  for (const [i, [clave, nombre, multiple, opciones]] of caracteristicas.entries()) {
    car[clave] = await Caracteristica.create({ comercioId: cid, nombre, multiple, orden: i });
    for (const [j, op] of opciones.entries()) {
      ops[op] = await OpcionCaracteristica.create({ comercioId: cid, caracteristicaId: car[clave].id, nombre: op, orden: j });
    }
  }

  // --- Tipos y qué características usa cada uno ----------------------------------------
  // [clave, nombre visible, características (las de "Tela" no van en el nombre)]
  const tiposDef = [
    ['remera', 'Remera', ['cuello', 'manga', 'calce', 'detalles', 'tela']],
    ['musculosa', 'Musculosa', ['cuello', 'calce', 'detalles', 'tela']],
    ['camisa', 'Camisa', ['manga', 'calce', 'detalles', 'tela']],
    ['buzo', 'Buzo', ['cuello', 'calce', 'detalles', 'tela']],
    ['pantalon', 'Pantalón', ['tiro', 'calce', 'detalles', 'tela']],
    ['short', 'Short', ['tiro', 'detalles', 'tela']],
    ['vestido', 'Vestido', ['largo', 'cuello', 'manga', 'detalles', 'tela']],
    ['pollera', 'Pollera', ['largo', 'tiro', 'detalles', 'tela']],
  ];
  const tipos = {};
  for (const [i, [clave, nombre, cars]] of tiposDef.entries()) {
    tipos[clave] = await TipoProducto.create({ comercioId: cid, nombre, orden: i });
    await TipoCaracteristica.bulkCreate(
      cars.map((c, j) => ({ tipoId: tipos[clave].id, caracteristicaId: car[c].id, orden: j, enNombre: c !== 'tela' }))
    );
  }

  // --- Modelos de ejemplo ------------------------------------------------------------------
  const ubicaciones = ['Perchero 1', 'Perchero 2', 'Perchero 3', 'Estante A', 'Estante B'];
  const letras = ['S', 'M', 'L', 'XL'];
  const numeros = ['38', '40', '42', '44'];
  // [tipo, opciones, precio, talles, stock negro, stock blanco]  (stock por talle en orden)
  const productos = [
    ['remera', ['Cuello redondo', 'Manga corta', 'Calce regular', 'Algodón'], 14500, letras, [3, 5, 4, 1], [2, 4, 3, 0]],
    ['remera', ['Cuello V', 'Manga corta', 'Calce ajustado', 'Morley'], 15900, letras, [2, 3, 2, 0], [1, 2, 2, 1]],
    ['remera', ['Cuello redondo', 'Manga corta', 'Calce oversize', 'Con brillos', 'Algodón'], 18900, letras, [0, 2, 3, 2], [1, 1, 0, 0]],
    ['remera', ['Cuello redondo', 'Manga larga', 'Calce regular', 'Algodón'], 17500, letras, [2, 2, 2, 1], [0, 0, 0, 0]],
    ['remera', ['Cuello V', 'Manga 3/4', 'Calce ajustado', 'Con botones', 'Morley'], 19900, letras, [1, 2, 1, 0], [1, 1, 1, 0]],
    ['musculosa', ['Cuello redondo', 'Calce regular', 'Algodón'], 11900, letras, [4, 4, 3, 2], [3, 5, 2, 1]],
    ['musculosa', ['Escote bote', 'Calce ajustado', 'Con brillos', 'Satén'], 16500, letras, [1, 2, 1, 0], [0, 1, 1, 0]],
    ['musculosa', ['Cuello V', 'Calce oversize', 'Con flecos', 'Algodón'], 14900, letras, [0, 0, 0, 0], [0, 0, 0, 0]],
    ['camisa', ['Manga larga', 'Calce regular', 'Con botones', 'Lino'], 32900, letras, [1, 2, 2, 1], [2, 3, 2, 1]],
    ['camisa', ['Manga corta', 'Calce oversize', 'Con botones', 'Con bolsillos', 'Algodón'], 29900, letras, [0, 1, 1, 0], [1, 2, 1, 0]],
    ['buzo', ['Cuello redondo', 'Calce oversize', 'Frisa'], 34900, letras, [2, 3, 3, 2], [1, 2, 1, 0]],
    ['buzo', ['Cuello alto', 'Calce regular', 'Con capucha', 'Con cierre', 'Frisa'], 41900, letras, [1, 2, 2, 1], [0, 1, 0, 0]],
    ['pantalon', ['Tiro alto', 'Calce ajustado', 'Jean'], 45900, numeros, [2, 3, 3, 1], [1, 2, 1, 0]],
    ['pantalon', ['Tiro alto', 'Calce oversize', 'Con roturas', 'Con bolsillos', 'Jean'], 48900, numeros, [1, 2, 2, 1], [0, 1, 1, 0]],
    ['pantalon', ['Tiro medio', 'Calce regular', 'Con bolsillos', 'Lino'], 39900, numeros, [0, 1, 2, 0], [2, 2, 1, 1]],
    ['short', ['Tiro alto', 'Con flecos', 'Con roturas', 'Jean'], 24900, numeros, [2, 2, 1, 0], [1, 2, 2, 0]],
    ['vestido', ['Midi', 'Escote bote', 'Sin mangas', 'Satén'], 52900, letras, [1, 1, 1, 0], [0, 1, 1, 0]],
    ['vestido', ['Corto', 'Cuello V', 'Manga corta', 'Con brillos', 'Algodón'], 38900, letras, [1, 2, 1, 1], [1, 1, 0, 0]],
    ['pollera', ['Largo', 'Tiro alto', 'Con botones', 'Lino'], 33900, letras, [1, 1, 2, 0], [1, 2, 1, 1]],
  ];

  for (const [i, [tipo, opciones, precio, tallesDelModelo, negro, blanco]] of productos.entries()) {
    const cantidades = [];
    tallesDelModelo.forEach((t, j) => {
      cantidades.push({ valor1Id: talles[t].id, valor2Id: colores.negro.id, cantidad: negro[j] });
      cantidades.push({ valor1Id: talles[t].id, valor2Id: colores.blanco.id, cantidad: blanco[j] });
    });
    const modelo = await modelosService.crear(cid, usuario.id, {
      tipoId: tipos[tipo].id,
      precio,
      costo: Math.round(precio * 0.45),
      ubicacion: ubicaciones[i % ubicaciones.length],
      opciones: opciones.map((o) => ops[o].id),
      cantidades,
    });
    // Foto del color con más stock primero.
    const orden = blanco.reduce((a, b) => a + b, 0) > negro.reduce((a, b) => a + b, 0) ? ['blanco', 'negro'] : ['negro', 'blanco'];
    await Foto.bulkCreate(orden.map((color, j) => ({ comercioId: cid, modeloId: modelo.id, clave: `demo:${tipo}-${color}.svg`, orden: j })));
  }

  const total = await Modelo.count({ where: { comercioId: cid } });
  console.log(`\nListo: "Local Demo" con ${total} modelos.`);
  console.log(`Ingreso: /c/${SLUG}  ·  ${ADMIN.email}  (contraseña en src/scripts/cargarDemo.js)\n`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
