const { app, request, sequelize, resetDb, crearComercioDePrueba, crearUsuarioConPermisos, auth } = require('./helpers');
const { Rol } = require('../src/models');
const { periodo } = require('../src/services/estadisticas.service');
const { nuevoPrecio } = require('../src/services/modelos.service');

let A;
let B;
let modelo; // remera de A: M-Negro 10, M-Blanco 4, precio 10000
let medios;

const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
const variante = (m, talle, color) => m.variantes.find((v) => v.valor1.nombre === talle && v.valor2.nombre === color);
const ficha = async (id, token = A.token) => (await request(app).get(`/api/modelos/${id}`).set(auth(token))).body;
const vender = (body, token = A.token) => request(app).post('/api/ventas').set(auth(token)).send(body);

beforeAll(async () => {
  await resetDb();
  A = await crearComercioDePrueba('gestion-a');
  B = await crearComercioDePrueba('gestion-b');
  const res = await request(app)
    .post('/api/modelos')
    .set(auth(A.token))
    .send({
      tipoId: A.tipos.remera.id,
      precio: 10000,
      costo: 4000,
      cantidades: [
        { valor1Id: A.v.M.id, valor2Id: A.v.negro.id, cantidad: 10 },
        { valor1Id: A.v.M.id, valor2Id: A.v.blanco.id, cantidad: 4 },
      ],
    });
  modelo = await ficha(res.body.id);
  medios = (await request(app).get('/api/medios-pago').set(auth(A.token))).body;
});

afterAll(() => sequelize.close());

describe('formas de pago', () => {
  test('un comercio nuevo trae las formas de pago básicas', () => {
    expect(medios.map((m) => m.nombre)).toEqual(['Efectivo', 'Transferencia', 'Débito', 'Crédito', 'Mercado Pago', 'Cuenta corriente']);
    expect(medios.find((m) => m.nombre === 'Efectivo').esEfectivo).toBe(true);
  });

  test('no se puede pagar con una forma de pago de otro comercio', async () => {
    const deB = (await request(app).get('/api/medios-pago').set(auth(B.token))).body[0];
    const res = await vender({ items: [{ varianteId: variante(modelo, 'M', 'Negro').id, cantidad: 1 }], pagos: [{ medioPagoId: deB.id, monto: 10000 }] });
    expect(res.status).toBe(400);
  });
});

describe('caja', () => {
  test('abrir, vender, anotar un gasto y cerrar con el efectivo contado', async () => {
    let res = await request(app).post('/api/caja/abrir').set(auth(A.token)).send({ montoInicial: 5000 });
    expect(res.status).toBe(201);
    expect((await request(app).post('/api/caja/abrir').set(auth(A.token)).send({ montoInicial: 0 })).status).toBe(409);

    const efectivo = medios.find((m) => m.esEfectivo).id;
    const transferencia = medios.find((m) => m.nombre === 'Transferencia').id;
    // 2 x 10000 con 10% = 18000: 8000 efectivo + 10000 transferencia
    res = await vender({
      items: [{ varianteId: variante(modelo, 'M', 'Negro').id, cantidad: 2 }],
      descuento: { tipo: 'porcentaje', valor: 10 },
      pagos: [
        { medioPagoId: efectivo, monto: 8000 },
        { medioPagoId: transferencia, monto: 10000 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ subtotal: 20000, descuento: 2000, total: 18000, enCaja: true });

    res = await request(app).post('/api/caja/movimientos').set(auth(A.token)).send({ tipo: 'egreso', concepto: 'Artículos de limpieza', monto: 1500, medioPagoId: efectivo });
    expect(res.status).toBe(201);
    expect(res.body.efectivoEsperado).toBe(5000 + 8000 - 1500);
    expect(res.body.cantidadVentas).toBe(1);

    res = await request(app).post('/api/caja/cerrar').set(auth(A.token)).send({ contado: 11000 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ esperado: 11500, contado: 11000, diferencia: -500 });
    expect((await request(app).get('/api/caja').set(auth(A.token))).body.abierta).toBe(false);
    const historial = (await request(app).get('/api/caja/historial').set(auth(A.token))).body;
    expect(historial[0].totalVentas).toBe(18000);
  });
});

describe('ventas con pagos, descuentos, cambios y anulación', () => {
  test('los pagos tienen que sumar el total', async () => {
    const res = await vender({ items: [{ varianteId: variante(modelo, 'M', 'Negro').id, cantidad: 1 }], pagos: [{ medioPagoId: medios[0].id, monto: 5000 }] });
    expect(res.status).toBe(400);
  });

  test('sin pagos se toma todo en efectivo', async () => {
    const res = await vender({ items: [{ varianteId: variante(modelo, 'M', 'Negro').id, cantidad: 1 }] });
    expect(res.status).toBe(201);
    expect(res.body.pagos).toEqual([{ medioPagoId: medios[0].id, monto: 10000, medio: 'Efectivo', cuentaDestinoId: null }]);
  });

  test('el vendedor no puede pasar su tope de descuento', async () => {
    const token = await crearUsuarioConPermisos(A, ['vender', 'ver_productos'], 'gestion-a');
    await Rol.update({ topeDescuento: 10 }, { where: { comercioId: A.comercio.id, esAdmin: false } });
    const linea = [{ varianteId: variante(modelo, 'M', 'Negro').id, cantidad: 1 }];
    expect((await vender({ items: linea, descuento: { tipo: 'porcentaje', valor: 15 } }, token)).status).toBe(403);
    expect((await vender({ items: linea, descuento: { tipo: 'monto', valor: 1000 } }, token)).status).toBe(201);
    // y no puede anular
    const ultima = (await request(app).get('/api/ventas').set(auth(token))).body[0];
    expect((await request(app).post(`/api/ventas/${ultima.id}/anular`).set(auth(token)).send({ motivo: 'x' })).status).toBe(403);
  });

  test('cambio: devuelve una prenda de una venta (al precio pagado) y se lleva otra', async () => {
    const negro = variante(modelo, 'M', 'Negro');
    const blanco = variante(modelo, 'M', 'Blanco');
    const original = await vender({ items: [{ varianteId: negro.id, cantidad: 2 }], descuento: { tipo: 'porcentaje', valor: 20 } });
    expect(original.body.total).toBe(16000);
    const det = (await request(app).get(`/api/ventas/${original.body.id}`).set(auth(A.token))).body;
    expect(det.items[0].precioPagado).toBe(8000);
    expect(det.items[0].sePuedeDevolver).toBe(2);

    const stockAntes = (await ficha(modelo.id)).variantes;
    const cambio = await vender({
      items: [
        { varianteId: negro.id, cantidad: -1, ventaItemId: det.items[0].id },
        { varianteId: blanco.id, cantidad: 1 },
      ],
    });
    expect(cambio.status).toBe(201);
    expect(cambio.body).toMatchObject({ subtotal: 10000, devuelto: -8000, total: 2000 });
    const stockDespues = (await ficha(modelo.id)).variantes;
    const s = (lista, v) => lista.find((x) => x.id === v.id).stock;
    expect(s(stockDespues, negro)).toBe(s(stockAntes, negro) + 1);
    expect(s(stockDespues, blanco)).toBe(s(stockAntes, blanco) - 1);

    // no se puede devolver más de lo vendido
    const demas = await vender({ items: [{ varianteId: negro.id, cantidad: -2, ventaItemId: det.items[0].id }] });
    expect(demas.status).toBe(400);

    // devolución sola: se le devuelve plata (total negativo)
    const devolucion = await vender({ items: [{ varianteId: negro.id, cantidad: -1, ventaItemId: det.items[0].id }] });
    expect(devolucion.status).toBe(201);
    expect(devolucion.body.total).toBe(-8000);
    expect(devolucion.body.pagos[0].monto).toBe(-8000);

    // la venta original ya tiene devoluciones: no se puede anular directo
    const anular = await request(app).post(`/api/ventas/${original.body.id}/anular`).set(auth(A.token)).send({ motivo: 'error' });
    expect(anular.status).toBe(409);
  });

  test('anular una venta vuelve el stock y deja la salida de plata', async () => {
    const negro = variante(modelo, 'M', 'Negro');
    const antes = (await ficha(modelo.id)).variantes.find((v) => v.id === negro.id).stock;
    const venta = await vender({ items: [{ varianteId: negro.id, cantidad: 1 }] });
    expect((await request(app).post(`/api/ventas/${venta.body.id}/anular`).set(auth(A.token)).send({})).status).toBe(400); // falta motivo
    const res = await request(app).post(`/api/ventas/${venta.body.id}/anular`).set(auth(A.token)).send({ motivo: 'Se cargó dos veces' });
    expect(res.status).toBe(200);
    expect((await ficha(modelo.id)).variantes.find((v) => v.id === negro.id).stock).toBe(antes);
    expect((await request(app).post(`/api/ventas/${venta.body.id}/anular`).set(auth(A.token)).send({ motivo: 'otra vez' })).status).toBe(409);
    const det = (await request(app).get(`/api/ventas/${venta.body.id}`).set(auth(A.token))).body;
    expect(det.anulada).toBe(true);
    expect(det.motivoAnulacion).toBe('Se cargó dos veces');
  });

  test('otro comercio no ve ni anula mis ventas', async () => {
    const lista = (await request(app).get('/api/ventas').set(auth(A.token))).body;
    expect((await request(app).get(`/api/ventas/${lista[0].id}`).set(auth(B.token))).status).toBe(404);
    expect((await request(app).post(`/api/ventas/${lista[0].id}/anular`).set(auth(B.token)).send({ motivo: 'x' })).status).toBe(404);
  });
});

describe('compras a proveedores', () => {
  test('una compra suma stock, guarda el costo y anota el pago', async () => {
    const prov = await request(app).post('/api/proveedores').set(auth(A.token)).send({ nombre: 'Fábrica Once', telefono: '11 5555-5555' });
    expect(prov.status).toBe(201);
    const antes = await ficha(modelo.id);
    const res = await request(app)
      .post('/api/compras')
      .set(auth(A.token))
      .send({
        proveedorId: prov.body.id,
        actualizarCosto: true,
        items: [
          { modeloId: modelo.id, valor1Id: A.v.M.id, valor2Id: A.v.negro.id, cantidad: 6, costoUnitario: 4500 },
          { modeloId: modelo.id, valor1Id: A.v.L.id, valor2Id: A.v.negro.id, cantidad: 4, costoUnitario: 4500 },
        ],
        pago: { medioPagoId: medios.find((m) => m.nombre === 'Transferencia').id, monto: 20000 },
      });
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ total: 45000, unidades: 10, pagado: 20000 });
    const despues = await ficha(modelo.id);
    expect(despues.stockTotal).toBe(antes.stockTotal + 10);
    expect(despues.costo).toBe(4500);
    expect(variante(despues, 'L', 'Negro').stock).toBe(4); // variante nueva

    const pago = await request(app).post(`/api/compras/${res.body.id}/pagos`).set(auth(A.token)).send({ medioPagoId: medios[0].id, monto: 25000 });
    expect(pago.body.pagos.reduce((s, p) => s + p.monto, 0)).toBe(45000);
    const lista = (await request(app).get('/api/compras').set(auth(A.token))).body;
    expect(lista[0]).toMatchObject({ proveedor: 'Fábrica Once', total: 45000, pagado: 45000 });
    expect((await request(app).get(`/api/compras/${res.body.id}`).set(auth(B.token))).status).toBe(404);
  });

  test('saldo por proveedor y pago a cuenta', async () => {
    const prov = (await request(app).post('/api/proveedores').set(auth(A.token)).send({ nombre: 'Taller Saldo' })).body;
    const comprar = (costo) => request(app).post('/api/compras').set(auth(A.token)).send({ proveedorId: prov.id, items: [{ modeloId: modelo.id, valor1Id: A.v.M.id, valor2Id: A.v.negro.id, cantidad: 1, costoUnitario: costo }] });
    await comprar(1000);
    await comprar(2000);
    const fila = async () => (await request(app).get('/api/proveedores/saldos').set(auth(A.token))).body.find((x) => x.id === prov.id);
    expect(await fila()).toMatchObject({ comprado: 3000, pagado: 0, debe: 3000 });
    const r = await request(app).post(`/api/proveedores/${prov.id}/pagos`).set(auth(A.token)).send({ monto: 1500, medioPagoId: medios[0].id });
    expect(r.status).toBe(200);
    expect(await fila()).toMatchObject({ pagado: 1500, debe: 1500 });
    expect((await request(app).post(`/api/proveedores/${prov.id}/pagos`).set(auth(A.token)).send({ monto: 9999, medioPagoId: medios[0].id })).status).toBe(400);
  });

  test('no se puede comprar un producto de otro comercio', async () => {
    const res = await request(app)
      .post('/api/compras')
      .set(auth(B.token))
      .send({ items: [{ modeloId: modelo.id, valor1Id: B.v.M.id, valor2Id: B.v.negro.id, cantidad: 1, costoUnitario: 1 }] });
    expect(res.status).toBe(404);
  });
});

describe('cambio de precios en grupo', () => {
  test('cálculo con redondeo', () => {
    expect(nuevoPrecio(14380, 'porcentaje', 10, 100)).toBe(15800);
    expect(nuevoPrecio(10000, 'porcentaje', -15, 0)).toBe(8500);
    expect(nuevoPrecio(10000, 'monto', 2500, 0)).toBe(12500);
    expect(nuevoPrecio(10000, 'fijo', 9990, 0)).toBe(9990);
  });

  test('primero muestra cómo queda y después aplica', async () => {
    const prueba = await request(app).post('/api/modelos/precios').set(auth(A.token)).send({ ids: [modelo.id], modo: 'porcentaje', valor: 10, redondeo: 100 });
    expect(prueba.body.cambios[0]).toMatchObject({ anterior: 10000, nuevo: 11000 });
    expect((await ficha(modelo.id)).precio).toBe(10000);
    await request(app).post('/api/modelos/precios').set(auth(A.token)).send({ ids: [modelo.id], modo: 'porcentaje', valor: 10, redondeo: 100, confirmar: true });
    expect((await ficha(modelo.id)).precio).toBe(11000);
    const historial = (await request(app).get(`/api/modelos/${modelo.id}/precios`).set(auth(A.token))).body;
    expect(historial[0]).toMatchObject({ anterior: 10000, nuevo: 11000 });
    // otro comercio no toca mis precios
    const ajeno = await request(app).post('/api/modelos/precios').set(auth(B.token)).send({ ids: [modelo.id], modo: 'fijo', valor: 1, confirmar: true });
    expect(ajeno.body.cantidad).toBe(0);
    expect((await ficha(modelo.id)).precio).toBe(11000);
  });
});

describe('estadísticas y cierres', () => {
  test('semana y mes de una fecha', () => {
    expect(periodo('semanal', '2026-12-06')).toEqual({ desde: '2026-11-30', hasta: '2026-12-06' });
    expect(periodo('mensual', '2026-02-10')).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' });
  });

  test('las estadísticas cuentan ventas, cambios y no las anuladas', async () => {
    const res = await request(app).get('/api/estadisticas').query({ desde: hoy(), hasta: hoy() }).set(auth(A.token));
    expect(res.status).toBe(200);
    const lista = (await request(app).get('/api/ventas?limite=100').set(auth(A.token))).body;
    const esperado = lista.filter((v) => !v.anulada).reduce((s, v) => s + v.total, 0);
    expect(res.body.ventas.total).toBe(esperado);
    expect(res.body.ventas.unidadesDevueltas).toBe(2);
    expect(res.body.ganancia.estimada).toBeGreaterThan(0);
    expect(res.body.porMedio.length).toBeGreaterThan(0);
    expect(res.body.top[0].id).toBe(modelo.id);
    expect(res.body.anterior).toMatchObject({ total: 0, cantidad: 0 });
    const delDia = (await request(app).get('/api/hoy').set(auth(A.token))).body;
    expect(delDia.ventas.total).toBe(esperado);
    expect(delDia.caja).toHaveProperty('abierta');
    expect(res.body.porDia[0].unidades).toBeGreaterThan(0);
    // B no ve nada de A
    const deB = await request(app).get('/api/estadisticas').query({ desde: hoy(), hasta: hoy() }).set(auth(B.token));
    expect(deB.body.ventas.total).toBe(0);
  });

  test('cierre semanal y mensual', async () => {
    const res = await request(app).post('/api/cierres').set(auth(A.token)).send({ tipo: 'mensual' });
    expect(res.status).toBe(201);
    await request(app).post('/api/cierres').set(auth(A.token)).send({ tipo: 'mensual' }); // regenerar no duplica
    await request(app).post('/api/cierres').set(auth(A.token)).send({ tipo: 'semanal' });
    const lista = (await request(app).get('/api/cierres').set(auth(A.token))).body;
    expect(lista).toHaveLength(2);
    expect(lista.find((c) => c.tipo === 'mensual').datos.cajas.cerradas).toBe(1);
    expect((await request(app).get('/api/cierres').set(auth(B.token))).body).toHaveLength(0);
  });

  test('sin permiso no se ven', async () => {
    const token = await crearUsuarioConPermisos(A, ['ver_productos', 'vender'], 'gestion-a');
    expect((await request(app).get('/api/estadisticas').query({ desde: hoy(), hasta: hoy() }).set(auth(token))).status).toBe(403);
  });
});

describe('tienda online', () => {
  test('prendida de fábrica; si se apaga, no se ve nada', async () => {
    expect((await request(app).get('/api/c/gestion-a')).body.tienda).toBe(true);
    await require('../src/services/funcionalidades.service').cambiar(A.comercio.id, 'tienda_online', false);
    expect((await request(app).get('/api/c/gestion-a')).body.tienda).toBe(false);
    expect((await request(app).get('/api/c/gestion-a/tienda/productos')).status).toBe(403);
  });

  test('prendida: muestra productos con stock, sin datos internos', async () => {
    await require('../src/services/funcionalidades.service').cambiar(A.comercio.id, 'tienda_online', true);
    await request(app).put('/api/comercio').set(auth(A.token)).send({ whatsapp: '+54 9 11 1234-5678', instagram: '@mi.local' });
    const info = (await request(app).get('/api/c/gestion-a/tienda')).body;
    expect(info.comercio).toMatchObject({ whatsapp: '+5491112345678', instagram: 'mi.local' });
    const lista = (await request(app).get('/api/c/gestion-a/tienda/productos')).body;
    expect(lista.resultados[0]).not.toHaveProperty('ubicacion');
    expect(lista.resultados[0]).not.toHaveProperty('stockTotal');
    const p = (await request(app).get(`/api/c/gestion-a/tienda/productos/${variante(modelo, 'M', 'Negro').codigo}`)).body;
    expect(p.elegida).toBe(variante(modelo, 'M', 'Negro').codigo);
    expect(p).not.toHaveProperty('costo');
    expect(p.variantes[0]).not.toHaveProperty('stock');
  });

});

describe('pedidos de la tienda online', () => {
  const base = '/api/c/gestion-a/tienda/pedidos';
  const cliente = { nombre: 'Ana Pérez', dni: '30.123.456', telefono: '3571 123456' };
  test('reserva stock, devuelve el ticket y se puede cancelar', async () => {
    await require('../src/services/funcionalidades.service').cambiar(A.comercio.id, 'tienda_online', true);
    const v = variante(modelo, 'M', 'Blanco');
    const antes = (await ficha(modelo.id)).variantes.find((x) => x.id === v.id).stock;
    const r = await request(app).post(base).send({ cliente, items: [{ codigo: v.codigo, cantidad: 2 }], total: 1 });
    expect(r.status).toBe(201);
    const precio = Number((await ficha(modelo.id)).precio);
    expect(r.body).toMatchObject({ estado: 'pendiente', subtotal: precio * 2, total: precio * 2, numero: 1 });
    expect(r.body.items[0]).toMatchObject({ talle: 'M', color: 'Blanco', cantidad: 2 });
    expect((await ficha(modelo.id)).variantes.find((x) => x.id === v.id).stock).toBe(antes - 2);
    expect((await request(app).get(`${base}/${r.body.token}`)).body.numero).toBe(1);
    const c = await request(app).post(`${base}/${r.body.token}/cancelar`);
    expect(c.body.estado).toBe('cancelado');
    expect((await ficha(modelo.id)).variantes.find((x) => x.id === v.id).stock).toBe(antes);
    expect((await request(app).post(`${base}/${r.body.token}/cancelar`)).status).toBe(409);
  });
  test('rechaza lo que no hay, datos faltantes y no deja a otro comercio ver el pedido', async () => {
    const v = variante(modelo, 'M', 'Blanco');
    expect((await request(app).post(base).send({ cliente, items: [{ codigo: v.codigo, cantidad: 999 }] })).status).toBe(400);
    expect((await request(app).post(base).send({ cliente: { ...cliente, dni: '123' }, items: [{ codigo: v.codigo, cantidad: 1 }] })).status).toBe(400);
    expect((await request(app).post(base).send({ cliente: { nombre: '' }, items: [{ codigo: v.codigo, cantidad: 1 }] })).status).toBe(400);
    expect((await request(app).post(base).send({ cliente, items: [] })).status).toBe(400);
    const ok = await request(app).post(base).send({ cliente, items: [{ codigo: v.codigo, cantidad: 1 }] });
    expect((await request(app).get(`/api/c/gestion-b/tienda/pedidos/${ok.body.token}`)).status).toBeGreaterThanOrEqual(403);
  });
  test('el local lo marca pagado y entregado', async () => {
    const res = (await request(app).get('/api/pedidos/resumen').set(auth(A.token))).body;
    expect(res.pendientes).toBeGreaterThanOrEqual(1);
    const lista = (await request(app).get('/api/pedidos').set(auth(A.token))).body;
    const p = lista.find((x) => x.estado === 'pendiente');
    const r = await request(app).post(`/api/pedidos/${p.numero}/pagado`).set(auth(A.token));
    expect(r.body.find((x) => x.numero === p.numero).estado).toBe('pagado');
    const e = await request(app).post(`/api/pedidos/${p.numero}/entregado`).set(auth(A.token));
    expect(e.body.find((x) => x.numero === p.numero).estado).toBe('entregado');
  });
  test('al cobrarlo entra como venta y al cancelarlo se deshace', async () => {
    const v = variante(modelo, 'M', 'Blanco');
    const antes = (await ficha(modelo.id)).variantes.find((x) => x.id === v.id).stock;
    const r = await request(app).post(base).send({ cliente, items: [{ codigo: v.codigo, cantidad: 1 }] });
    expect((await ficha(modelo.id)).variantes.find((x) => x.id === v.id).stock).toBe(antes - 1);
    const pagado = await request(app).post(`/api/pedidos/${r.body.numero}/pagado`).set(auth(A.token)).send({});
    expect(pagado.status).toBe(200);
    const { Pedido, Venta } = require('../src/models');
    const ped = await Pedido.findOne({ where: { numero: r.body.numero, comercioId: A.comercio.id } });
    expect(ped.ventaId).toBeTruthy();
    const venta = await Venta.findByPk(ped.ventaId);
    expect(venta.canal).toBe('online');
    expect(Number(venta.total)).toBe(r.body.total);
    expect((await ficha(modelo.id)).variantes.find((x) => x.id === v.id).stock).toBe(antes - 1);
    const c = await request(app).post(`/api/pedidos/${r.body.numero}/cancelar`).set(auth(A.token));
    expect(c.body.find((x) => x.numero === r.body.numero).estado).toBe('cancelado');
    expect((await Venta.findByPk(ped.ventaId)).anuladaEn).toBeTruthy();
    expect((await ficha(modelo.id)).variantes.find((x) => x.id === v.id).stock).toBe(antes);
  });
  test('fotos y videos por color', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const video = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(40)]);
    const f1 = await request(app).post(`/api/modelos/${modelo.id}/fotos`).set(auth(A.token)).attach('foto', png, 'a.png');
    expect(f1.status).toBe(201);
    const v = variante(modelo, 'M', 'Blanco');
    const f2 = await request(app).post(`/api/modelos/${modelo.id}/fotos`).set(auth(A.token)).field('colorId', String(v.valor2.id)).attach('foto', video, 'v.mp4');
    expect(f2.status).toBe(201);
    expect(f2.body).toMatchObject({ tipo: 'video', colorId: v.valor2.id });
    const fi = await ficha(modelo.id);
    expect(fi.fotos.find((x) => x.id === f2.body.id)).toMatchObject({ tipo: 'video', colorId: v.valor2.id });
    expect((await request(app).put(`/api/modelos/${modelo.id}/fotos/${f1.body.id}/color`).set(auth(A.token)).send({ colorId: v.valor2.id })).status).toBe(204);
    expect((await request(app).put(`/api/modelos/${modelo.id}/fotos/${f1.body.id}/color`).set(auth(A.token)).send({ colorId: 999999 })).status).toBe(400);
  });
});

describe('pago parcial y tarjetas en pedidos online', () => {
  const base = '/api/c/gestion-a/tienda/pedidos';
  const cliente = { nombre: 'Ana Pérez', dni: '30.123.456', telefono: '3571 123456' };
  const medios = async () => (await request(app).get('/api/medios-pago').set(auth(A.token))).body;
  const pedir = async () => (await request(app).post(base).send({ cliente, items: [{ codigo: variante(modelo, 'M', 'Blanco').codigo, cantidad: 1 }] })).body;
  const cobrar = (numero, datos) => request(app).post(`/api/pedidos/${numero}/pagado`).set(auth(A.token)).send(datos);

  test('paga una parte y el resto queda en la cuenta del cliente', async () => {
    const efectivo = (await medios()).find((m) => m.esEfectivo);
    const c = (await request(app).post('/api/clientes').set(auth(A.token)).send({ nombre: 'Parcial Online' })).body;
    const p = await pedir();
    expect((await cobrar(p.numero, { medioPagoId: efectivo.id, entrega: 1000 })).status).toBe(400); // falta el cliente
    const r = await cobrar(p.numero, { medioPagoId: efectivo.id, entrega: 1000, clienteId: c.id });
    expect(r.status).toBe(200);
    expect(r.body.find((x) => x.numero === p.numero)).toMatchObject({ estado: 'pagado', aCuenta: p.total - 1000 });
    const estado = (await request(app).get(`/api/clientes/${c.id}/estado-cuenta`).set(auth(A.token))).body;
    expect(estado.saldo).toBe(p.total - 1000);
    await request(app).post(`/api/pedidos/${p.numero}/cancelar`).set(auth(A.token));
    expect((await request(app).get(`/api/clientes/${c.id}/estado-cuenta`).set(auth(A.token))).body.saldo).toBe(0);
  });

  test('suma el recargo de la tarjeta y sus cuotas, en el pedido y en la venta del local', async () => {
    const credito = (await medios()).find((m) => !m.esEfectivo && !m.esCuentaCorriente);
    const cambiar = (planes) => request(app).put(`/api/medios-pago/${credito.id}`).set(auth(A.token)).send({ nombre: credito.nombre, planes });
    expect((await cambiar([{ tarjeta: 'Visa', cuotas: 0, recargo: 10 }])).status).toBe(400);
    expect((await cambiar([{ tarjeta: 'Visa', cuotas: 3, recargo: 10 }])).status).toBe(200);
    const cuenta = (await request(app).post('/api/cuentas-destino').set(auth(A.token)).send({ nombre: 'Cuenta tarjeta' })).body;
    const datos = { medioPagoId: credito.id, cuentaDestinoId: cuenta.id };
    const p = await pedir();
    expect((await cobrar(p.numero, datos)).status).toBe(400); // falta tarjeta y cuotas
    const r = await cobrar(p.numero, { ...datos, tarjeta: 'Visa', cuotas: 3 });
    const conRecargo = Math.round(p.total * 110) / 100;
    expect(r.body.find((x) => x.numero === p.numero)).toMatchObject({ total: conRecargo });

    const v = variante(modelo, 'M', 'Blanco');
    const venta = await request(app).post('/api/ventas').set(auth(A.token)).send({ items: [{ varianteId: v.id, cantidad: 1 }], pagos: [{ ...datos, monto: p.total, tarjeta: 'Visa', cuotas: 3 }] });
    expect(venta.status).toBe(201);
    expect(venta.body).toMatchObject({ total: conRecargo, recargo: conRecargo - p.total });
    expect(venta.body.pagos[0]).toMatchObject({ tarjeta: 'Visa', cuotas: 3, monto: conRecargo });
    await cambiar([]);
  });
});

// Al final: crea un pedido, y las pruebas de pedidos cuentan la numeración desde 1.
describe('secciones de la tienda online', () => {
  test('secciones: hombre/mujer, novedades y oportunidades (se cobra el precio de oferta)', async () => {
    const lista = async (query) => (await request(app).get('/api/c/gestion-a/tienda/productos').query(query)).body.resultados;
    const editar = (datos) => request(app).put(`/api/modelos/${modelo.id}`).set(auth(A.token)).send(datos);
    const original = await ficha(modelo.id);
    const esta = (r) => r.some((m) => m.numero === original.numero);

    // Recién cargado: es de mujer, nuevo y sin oferta.
    expect(esta(await lista({ genero: 'mujer', novedades: '1' }))).toBe(true);
    expect(esta(await lista({ genero: 'hombre' }))).toBe(false);
    expect(esta(await lista({ ofertas: '1' }))).toBe(false);

    expect((await editar({ precioOferta: original.precio })).status).toBe(400);
    expect((await editar({ genero: 'otro' })).status).toBe(400);
    expect((await editar({ genero: 'unisex', precioOferta: original.precio - 100 })).status).toBe(200);
    expect(esta(await lista({ genero: 'hombre' }))).toBe(true);
    const enOferta = (await lista({ ofertas: '1' })).find((m) => m.numero === original.numero);
    expect(enOferta).toMatchObject({ precio: original.precio - 100, precioAntes: original.precio, nuevo: true });
    expect((await request(app).get('/api/c/gestion-a/tienda')).body.menu.hombre.ofertas).toBe(true);

    const v = variante(modelo, 'M', 'Negro');
    const pedido = await request(app).post('/api/c/gestion-a/tienda/pedidos').send({ cliente: { nombre: 'Ana Pérez', dni: '30.123.456', telefono: '3571 123456' }, items: [{ codigo: v.codigo, cantidad: 1 }] });
    expect(pedido.body.total).toBe(original.precio - 100);
    await request(app).post(`/api/c/gestion-a/tienda/pedidos/${pedido.body.token}/cancelar`);

    expect((await editar({ genero: 'mujer', precioOferta: null })).status).toBe(200);
    expect(esta(await lista({ ofertas: '1' }))).toBe(false);
  });
});

describe('pago en la tienda online', () => {
  const cuenta = (datos) => request(app).post('/api/cuentas-destino').set(auth(A.token)).send(datos);
  const pedir = async (forma, anterior) => {
    const v = variante(modelo, 'M', 'Negro');
    const r = await request(app).post('/api/c/gestion-a/tienda/pedidos').send({ forma, anterior, cliente: { nombre: 'Ana Pérez', dni: '30.123.456', telefono: '3571 123456' }, items: [{ codigo: v.codigo, cantidad: 1 }] });
    expect(r.status).toBe(201);
    return r.body;
  };
  const cancelar = (p) => request(app).post(`/api/c/gestion-a/tienda/pedidos/${p.token}/cancelar`);

  test('los alias se turnan y quien rehace la compra se queda con el mismo', async () => {
    await cuenta({ nombre: 'Uno', detalle: 'alias.uno' });
    await cuenta({ nombre: 'Dos', detalle: 'alias.dos' });
    await cuenta({ nombre: 'Interna', detalle: 'alias.interno', enTienda: false });

    const a = await pedir('transferencia');
    const b = await pedir('transferencia');
    expect([a.aliasPago, b.aliasPago].sort()).toEqual(['alias.dos', 'alias.uno']);
    const c = await pedir('transferencia');
    expect(c.aliasPago).toBe(a.aliasPago);

    const d = await pedir('transferencia', b.token);
    expect(d).toMatchObject({ aliasPago: b.aliasPago, medioPago: 'transferencia' });
    expect((await request(app).get(`/api/c/gestion-a/tienda/pedidos/${b.token}`)).body.estado).toBe('cancelado');

    const local = await pedir('local');
    expect(local).toMatchObject({ medioPago: 'local', aliasPago: null, estado: 'pendiente' });
    for (const p of [a, c, d, local]) await cancelar(p);
  });
});
