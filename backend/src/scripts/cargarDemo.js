/**
 * Datos de ejemplo para mostrar la demo: un comercio "Local Demo" de ropa
 * blanca y negra con su catálogo y ~18 modelos inventados.
 *
 *   npm run demo
 *
 * Cuentas: ADMIN (todo) y VENDEDOR (solo vender y ver productos), definidas abajo.
 *
 * Borra y vuelve a crear SOLO el comercio "local-demo" (no toca otros).
 * Ingreso: http://localhost:5173/panel
 */
const fs = require('fs');
const path = require('path');
const { FOTOS_DIR } = require('../services/almacenamiento');
const { sequelize, Comercio, TipoProducto, Caracteristica, OpcionCaracteristica, TipoCaracteristica, ValorAtributo, Foto, Modelo } = require('../models');
const { ejecutarMigraciones } = require('../db/migrar');
const { crearComercio } = require('../services/comercios.service');
const modelosService = require('../services/modelos.service');
const ventasService = require('../services/ventas.service');
const comprasService = require('../services/compras.service');
const comerciosService = require('../services/comercios.service');
const funcionalidades = require('../services/funcionalidades.service');
const estadisticasService = require('../services/estadisticas.service');
const { MedioPago, Variante, VentaPago, Rol, Usuario } = require('../models');
const { hashPassword } = require('../services/auth.service');

const SLUG = 'local-demo';
const ADMIN = { nombre: 'Administración', usuario: 'admin', password: 'admin123' };
const VENDEDOR = { nombre: 'Vendedora', usuario: 'vendedor', password: 'vendedor123' };

async function borrarComercio(slug) {
  const comercio = await Comercio.findOne({ where: { slug } });
  if (!comercio) return;
  const c = { replacements: { id: comercio.id } };
  // compras (con sus renglones) y movimientos de dinero van antes que variantes/usuarios.
  const tablas = ['movimientos_stock', 'movimientos_dinero', 'compras', 'venta_items', 'ventas', 'fotos', 'variantes', 'modelo_opciones', 'modelos', 'tipo_caracteristicas', 'opciones_caracteristica', 'caracteristicas', 'tipos_producto', 'valores_atributo', 'usuarios', 'roles', 'comercio_funcionalidades'];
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

  // Una cuenta de vendedora, para ver qué se le restringe.
  const rolVendedor = await Rol.create({ comercioId: cid, nombre: 'Vendedor', esAdmin: false, permisos: ['ver_productos', 'vender'], topeDescuento: 10 });
  await Usuario.create({ comercioId: cid, rolId: rolVendedor.id, nombre: VENDEDOR.nombre, usuario: VENDEDOR.usuario, passwordHash: await hashPassword(VENDEDOR.password) });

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

  await historialDeEjemplo(cid, usuario);
  await cierresDeEjemplo(cid, usuario);

  const total = await Modelo.count({ where: { comercioId: cid } });
  console.log(`\nListo: "Local Demo" con ${total} modelos, ventas de ejemplo y la tienda online prendida.`);
  console.log(`Ingreso: /panel  ·  usuarios "${ADMIN.usuario}" y "${VENDEDOR.usuario}"  (contraseñas en src/scripts/cargarDemo.js)\n`);
}

/** Cierres de las últimas 6 semanas y de los últimos 2 meses (más el actual), para ver cómo vienen. */
async function cierresDeEjemplo(cid, usuario) {
  const hoy = new Date();
  const iso = (d) => d.toISOString().slice(0, 10);
  for (let s = 6; s >= 0; s--) {
    await estadisticasService.generarCierre(cid, usuario.id, { tipo: 'semanal', fecha: iso(new Date(hoy.getTime() - s * 7 * 86400000)) });
  }
  for (let m = 2; m >= 0; m--) {
    await estadisticasService.generarCierre(cid, usuario.id, { tipo: 'mensual', fecha: iso(new Date(hoy.getFullYear(), hoy.getMonth() - m, 15)) });
  }
  console.log('Cierres de ejemplo: 7 semanales y 3 mensuales');
}

/**
 * Movimiento de ejemplo para que Estadísticas, Compras y la tienda no se
 * vean vacías: datos del local, una compra a un proveedor y ventas de las
 * últimas 6 semanas (con las fechas corridas hacia atrás). Los números son
 * pseudoaleatorios pero salen siempre iguales.
 */
async function historialDeEjemplo(cid, usuario) {
  await comerciosService.guardarDatos(cid, {
    whatsapp: '+5491100000000',
    instagram: 'local.demo',
    direccion: 'Av. de Ejemplo 1234, Local 5',
    horario: 'Lunes a sábados de 10 a 20',
    presentacion: 'Ropa de mujer: básicos y prendas de temporada. Consultanos por WhatsApp y te reservamos el talle.',
  });
  await funcionalidades.cambiar(cid, 'tienda_online', true);
  // Los productos "se cargaron" hace 70 días (así se ve qué no se vende).
  await sequelize.query(`UPDATE modelos SET "createdAt" = now() - interval '70 days' WHERE "comercioId" = :cid`, { replacements: { cid } });
  await sequelize.query(`UPDATE movimientos_stock SET "createdAt" = now() - interval '70 days' WHERE "comercioId" = :cid`, { replacements: { cid } });

  let semilla = 7;
  const azar = () => ((semilla = (semilla * 16807) % 2147483647) - 1) / 2147483646;
  const elegir = (lista) => lista[Math.floor(azar() * lista.length)];
  const fechar = (tabla, campo, id, fecha) =>
    sequelize.query(`UPDATE ${tabla} SET "createdAt" = :fecha, "updatedAt" = :fecha WHERE "${campo}" = :id`, { replacements: { fecha, id } });
  const haceDias = (dias, hora) => {
    const d = new Date();
    d.setDate(d.getDate() - dias);
    d.setHours(hora, Math.floor(azar() * 60), 0, 0);
    return d;
  };
  const admin = { id: usuario.id, rol: { esAdmin: true } };

  // Una compra hace 40 días: entran 3 de cada variante de los primeros 4 modelos.
  const prov = await comprasService.guardarProveedor(cid, null, { nombre: 'Taller de ejemplo', telefono: '11 0000-0000' });
  const modelos = await Modelo.findAll({ where: { comercioId: cid }, order: [['numero', 'ASC']] });
  const items = [];
  for (const m of modelos.slice(0, 4)) {
    const vs = await Variante.findAll({ where: { modeloId: m.id } });
    for (const v of vs) items.push({ modeloId: m.id, valor1Id: v.valor1Id, valor2Id: v.valor2Id, cantidad: 3, costoUnitario: Number(m.costo) });
  }
  const medios = await MedioPago.findAll({ where: { comercioId: cid }, order: [['orden', 'ASC']] });
  const compra = await comprasService.crear(cid, usuario.id, { proveedorId: prov.id, items, pago: { medioPagoId: medios[1].id, monto: 150000 }, nota: 'Compra de ejemplo' });
  const fechaCompra = haceDias(40, 11);
  await fechar('compras', 'id', compra.id, fechaCompra);
  await fechar('movimientos_stock', 'compraId', compra.id, fechaCompra);
  await fechar('movimientos_dinero', 'compraId', compra.id, fechaCompra);

  // Ventas de los últimos 42 días (más los sábados, nada los domingos).
  const pesosMedio = [0, 0, 0, 1, 1, 2, 3, 4, 4]; // índice en "medios": más efectivo y transferencia
  let cantidad = 0;
  // Hoy siempre hay 2 ventas (un rato antes de cargar la demo), para que el inicio muestre algo.
  for (let dias = 42; dias >= 0; dias--) {
    const dia = haceDias(dias, 12).getDay();
    const porDia = dias === 0 ? 2 : dia === 0 ? 0 : dia === 6 ? 3 : Math.floor(azar() * 3);
    for (let k = 0; k < porDia; k++) {
      const disponibles = (await Variante.findAll({ where: { comercioId: cid, activo: true }, attributes: ['id', 'stock'] })).filter((v) => v.stock > 1);
      if (!disponibles.length) break;
      const lineas = [{ varianteId: elegir(disponibles).id, cantidad: 1 }];
      const otra = elegir(disponibles);
      if (azar() < 0.3 && otra.id !== lineas[0].varianteId) lineas.push({ varianteId: otra.id, cantidad: 1 });
      const venta = await ventasService.crear(cid, admin, {
        items: lineas,
        descuento: azar() < 0.2 ? { tipo: 'porcentaje', valor: 10 } : undefined,
      });
      await VentaPago.update({ medioPagoId: medios[elegir(pesosMedio)].id }, { where: { ventaId: venta.id } });
      let hora = haceDias(dias, 10 + Math.floor(azar() * 10));
      if (dias === 0) {
        const medianoche = new Date();
        medianoche.setHours(0, 0, 0, 0);
        hora = new Date(Math.max(Date.now() - (k + 1) * 47 * 60000, medianoche.getTime() + (k + 1) * 60000));
      }
      await fechar('ventas', 'id', venta.id, hora);
      await fechar('movimientos_stock', 'ventaId', venta.id, hora);
      cantidad++;
    }
  }
  console.log(`Ventas de ejemplo: ${cantidad}`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sequelize.close());
