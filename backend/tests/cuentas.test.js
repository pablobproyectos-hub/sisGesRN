const { app, request, sequelize, resetDb, crearComercioDePrueba, crearUsuarioConPermisos, auth } = require('./helpers');

let A;
let B;
let variantes; // [M-Negro, M-Blanco] de una remera de A a $10000
let medios;
const medio = (nombre) => medios.find((m) => m.nombre === nombre);

const get = (ruta, token = A.token) => request(app).get(`/api${ruta}`).set(auth(token));
const post = (ruta, body, token = A.token) => request(app).post(`/api${ruta}`).set(auth(token)).send(body);
const item = (n = 0, cantidad = 1) => ({ varianteId: variantes[n].id, cantidad });

beforeAll(async () => {
  await resetDb();
  A = await crearComercioDePrueba('cuentas-a');
  B = await crearComercioDePrueba('cuentas-b');
  const res = await post('/modelos', {
    tipoId: A.tipos.remera.id,
    precio: 10000,
    costo: 4000,
    cantidades: [
      { valor1Id: A.v.M.id, valor2Id: A.v.negro.id, cantidad: 50 },
      { valor1Id: A.v.M.id, valor2Id: A.v.blanco.id, cantidad: 50 },
    ],
  });
  variantes = (await get(`/modelos/${res.body.id}`)).body.variantes;
  medios = (await get('/medios-pago')).body;
});

afterAll(() => sequelize.close());

describe('formas de pago nuevas', () => {
  test('trae Cuenta corriente y la transferencia pregunta la cuenta', () => {
    expect(medio('Cuenta corriente')).toMatchObject({ esCuentaCorriente: true, esEfectivo: false });
    expect(medio('Transferencia').pideCuenta).toBe(true);
    expect(medio('Efectivo').pideCuenta).toBe(false);
  });
});

describe('caja automática', () => {
  test('sin caja abierta, la primera venta la abre sola arrancando en 0', async () => {
    let estado = (await get('/caja')).body;
    expect(estado).toMatchObject({ abierta: false, arrancaCon: 0 });
    const res = await post('/ventas', { items: [item()] });
    expect(res.status).toBe(201);
    expect(res.body.enCaja).toBe(true);
    estado = (await get('/caja')).body;
    expect(estado).toMatchObject({ abierta: true, abiertaSola: true, montoInicial: 0, efectivoEsperado: 10000 });
  });

  test('cerrar sin contar, retirando una parte: lo que queda arranca la próxima', async () => {
    const res = await post('/caja/cerrar', { retirado: 7000 });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ esperado: 10000, contado: null, diferencia: null, retirado: 7000, queda: 3000 });
    expect((await get('/caja')).body).toMatchObject({ abierta: false, arrancaCon: 3000 });
    const historial = (await get('/caja/historial')).body;
    expect(historial[0]).toMatchObject({ contado: null, diferencia: null, retirado: 7000, queda: 3000 });

    await post('/ventas', { items: [item()] });
    expect((await get('/caja')).body).toMatchObject({ abierta: true, montoInicial: 3000, efectivoEsperado: 13000 });
  });

  test('no se puede retirar más de lo que hay', async () => {
    const res = await post('/caja/cerrar', { contado: 13000, retirado: 20000 });
    expect(res.status).toBe(400);
    expect(res.body.error.codigo).toBe('RETIRO_MAYOR');
  });

  test('si quedó abierta de ayer, se cierra sola y se abre la de hoy', async () => {
    const vieja = (await get('/caja')).body;
    const ayer = new Date(Date.now() - 26 * 3600 * 1000);
    await sequelize.query('UPDATE cajas SET "abiertaEn" = :ayer WHERE id = :id', { replacements: { ayer, id: vieja.id } });

    // Con solo mirar la caja, la de ayer se cierra sola con lo calculado.
    expect((await get('/caja')).body).toMatchObject({ abierta: false, arrancaCon: 13000 });
    const historial = (await get('/caja/historial')).body;
    expect(historial[0]).toMatchObject({ id: vieja.id, esperado: 13000, contado: null, queda: 13000, cerradaSola: true });

    await post('/ventas', { items: [item()] });
    const hoy = (await get('/caja')).body;
    expect(hoy.id).not.toBe(vieja.id);
    expect(hoy).toMatchObject({ montoInicial: 13000, efectivoEsperado: 23000 });
  });

  test('dos ventas al mismo tiempo usan la misma caja', async () => {
    await post('/caja/cerrar', {});
    const [r1, r2] = await Promise.all([post('/ventas', { items: [item()] }), post('/ventas', { items: [item(1)] })]);
    expect([r1.status, r2.status]).toEqual([201, 201]);
    const [[{ abiertas }]] = await sequelize.query(`SELECT COUNT(*)::int AS abiertas FROM cajas WHERE "comercioId" = :c AND "cerradaEn" IS NULL`, { replacements: { c: A.comercio.id } });
    expect(abiertas).toBe(1);
    expect((await get('/caja')).body.cantidadVentas).toBe(2);
  });

  test('abrir a mano sigue funcionando y sin monto arranca con lo que quedó', async () => {
    const cierre = (await post('/caja/cerrar', { contado: 5000 })).body;
    expect(cierre).toMatchObject({ queda: 5000 });
    const res = await post('/caja/abrir', {});
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ abierta: true, montoInicial: 5000, abiertaSola: false });
  });
});

describe('cuentas donde llegan las transferencias', () => {
  let cuentaLaura;
  let cuentaAna;

  test('se cargan desde la configuración', async () => {
    cuentaLaura = (await post('/cuentas-destino', { nombre: 'Mercado Pago Laura', detalle: 'laura.mp' })).body;
    cuentaAna = (await post('/cuentas-destino', { nombre: 'Banco Nación Ana' })).body;
    expect((await post('/cuentas-destino', { nombre: '  ' })).status).toBe(400);
    expect((await get('/cuentas-destino')).body.map((c) => c.nombre)).toEqual(['Mercado Pago Laura', 'Banco Nación Ana']);
    // Las de otro comercio no se ven.
    expect((await get('/cuentas-destino', B.token)).body).toEqual([]);
  });

  test('cobrar con transferencia pide elegir la cuenta', async () => {
    const sinCuenta = await post('/ventas', { items: [item()], pagos: [{ medioPagoId: medio('Transferencia').id, monto: 10000 }] });
    expect(sinCuenta.status).toBe(400);
    expect(sinCuenta.body.error.codigo).toBe('FALTA_CUENTA');

    const res = await post('/ventas', {
      items: [item(0, 2)],
      pagos: [
        { medioPagoId: medio('Transferencia').id, monto: 15000, cuentaDestinoId: cuentaLaura.id },
        { medioPagoId: medio('Efectivo').id, monto: 5000 },
      ],
    });
    expect(res.status).toBe(201);
    const venta = (await get(`/ventas/${res.body.id}`)).body;
    expect(venta.pagos).toEqual(expect.arrayContaining([{ medio: 'Transferencia', cuenta: 'Mercado Pago Laura', monto: 15000 }]));

    const estado = (await get('/caja')).body;
    expect(estado.porCuenta).toEqual([{ cuentaId: cuentaLaura.id, cuenta: 'Mercado Pago Laura', monto: 15000 }]);
  });

  test('no se puede usar una cuenta de otro comercio', async () => {
    const deB = (await post('/cuentas-destino', { nombre: 'Cuenta de B' }, B.token)).body;
    const res = await post('/ventas', { items: [item()], pagos: [{ medioPagoId: medio('Transferencia').id, monto: 10000, cuentaDestinoId: deB.id }] });
    expect(res.status).toBe(400);
  });

  test('una cuenta apagada no aparece al cobrar, y la forma de pago puede dejar de preguntar', async () => {
    await request(app).put(`/api/cuentas-destino/${cuentaAna.id}`).set(auth(A.token)).send({ activo: false });
    expect((await get('/cuentas-destino')).body.map((c) => c.nombre)).toEqual(['Mercado Pago Laura']);
    expect((await get('/cuentas-destino?todas=1')).body).toHaveLength(2);

    const mp = medio('Mercado Pago');
    await request(app).put(`/api/medios-pago/${mp.id}`).set(auth(A.token)).send({ nombre: mp.nombre, pideCuenta: true });
    expect((await post('/ventas', { items: [item()], pagos: [{ medioPagoId: mp.id, monto: 10000 }] })).status).toBe(400);
    await request(app).put(`/api/medios-pago/${mp.id}`).set(auth(A.token)).send({ nombre: mp.nombre, pideCuenta: false });
    expect((await post('/ventas', { items: [item()], pagos: [{ medioPagoId: mp.id, monto: 10000 }] })).status).toBe(201);
  });
});

describe('clientes y cuenta corriente', () => {
  let laura;
  let pedro;
  const cc = () => medio('Cuenta corriente').id;

  test('alta de clientes: nombre obligatorio, teléfono y DNI opcionales, DNI sin repetir', async () => {
    let res = await post('/clientes', { nombre: 'Laura Pérez', telefono: '11 5555-1234', dni: '30.123.456' });
    expect(res.status).toBe(201);
    laura = res.body;
    expect(laura).toMatchObject({ nombre: 'Laura Pérez', dni: '30123456', saldo: 0, movimientos: [] });
    pedro = (await post('/clientes', { nombre: 'Pedro Gómez' })).body;
    expect((await post('/clientes', { nombre: '' })).status).toBe(400);
    res = await post('/clientes', { nombre: 'Otra', dni: '30123456' });
    expect(res.status).toBe(409);
  });

  test('vender a cuenta corriente exige cliente y suma a su deuda', async () => {
    const sinCliente = await post('/ventas', { items: [item()], pagos: [{ medioPagoId: cc(), monto: 10000 }] });
    expect(sinCliente.status).toBe(400);
    expect(sinCliente.body.error.codigo).toBe('FALTA_CLIENTE');

    // 2 prendas: 5000 en efectivo y 15000 a cuenta.
    const res = await post('/ventas', {
      items: [item(0, 2)],
      clienteId: laura.id,
      pagos: [
        { medioPagoId: medio('Efectivo').id, monto: 5000 },
        { medioPagoId: cc(), monto: 15000 },
      ],
    });
    expect(res.status).toBe(201);
    expect(res.body.cliente).toEqual({ id: laura.id, nombre: 'Laura Pérez' });
    const ficha = (await get(`/clientes/${laura.id}`)).body;
    expect(ficha.saldo).toBe(15000);
    expect(ficha.movimientos[0]).toMatchObject({ tipo: 'compra', monto: 15000, saldo: 15000, ventaId: res.body.id });

    // Lo fiado no es efectivo: la caja no lo espera en el cajón.
    const estado = (await get('/caja')).body;
    const fila = estado.porMedio.find((m) => m.esCuentaCorriente);
    expect(fila.ventas).toBe(15000);
  });

  test('el cliente paga una parte: baja la deuda y la plata entra en la caja', async () => {
    const antes = (await get('/caja')).body.efectivoEsperado;
    let res = await post(`/clientes/${laura.id}/pagos`, { monto: 6000, medioPagoId: medio('Efectivo').id });
    expect(res.status).toBe(201);
    expect(res.body.saldo).toBe(9000);
    expect(res.body.ultimoPago).toMatchObject({ monto: 6000 });
    expect(res.body.movimientos[0]).toMatchObject({ tipo: 'pago', monto: -6000, saldo: 9000, medio: 'Efectivo' });
    const caja = (await get('/caja')).body;
    expect(caja.efectivoEsperado).toBe(antes + 6000);
    expect(caja.movimientos.at(-1)).toMatchObject({ tipo: 'ingreso', concepto: 'Pago de cuenta corriente · Laura Pérez', automatico: true });

    // Por transferencia: hay que decir a qué cuenta llegó.
    res = await post(`/clientes/${laura.id}/pagos`, { monto: 1000, medioPagoId: medio('Transferencia').id });
    expect(res.status).toBe(400);
    const cuenta = (await get('/cuentas-destino')).body[0];
    res = await post(`/clientes/${laura.id}/pagos`, { monto: 1000, medioPagoId: medio('Transferencia').id, cuentaDestinoId: cuenta.id });
    expect(res.body.movimientos[0]).toMatchObject({ medio: 'Transferencia', cuenta: cuenta.nombre, saldo: 8000 });

    // No se puede "pagar" con la cuenta corriente.
    expect((await post(`/clientes/${laura.id}/pagos`, { monto: 1000, medioPagoId: cc() })).status).toBe(400);
  });

  test('ajuste con fecha vieja (deuda que traía de antes), sin tocar la caja', async () => {
    const caja = (await get('/caja')).body.efectivoEsperado;
    const res = await post(`/clientes/${pedro.id}/ajustes`, { monto: 25000, concepto: 'Saldo anterior (libreta)', fecha: '2026-10-01' });
    expect(res.status).toBe(201);
    expect(res.body.saldo).toBe(25000);
    expect(res.body.movimientos[0].fecha.slice(0, 10)).toBe('2026-10-01');
    expect((await get('/caja')).body.efectivoEsperado).toBe(caja);
    expect((await post(`/clientes/${pedro.id}/ajustes`, { monto: 100, concepto: 'x', fecha: '2999-01-01' })).status).toBe(400);
    expect((await post(`/clientes/${pedro.id}/ajustes`, { monto: 100 })).status).toBe(400);
  });

  test('lista con saldos, total adeudado, búsqueda y orden', async () => {
    await post('/clientes', { nombre: 'Ana Sin Deuda', telefono: '351 444-9999' });
    let lista = (await get('/clientes')).body;
    expect(lista).toMatchObject({ totalDeuda: 33000, deudores: 2 });
    expect(lista.clientes.map((c) => c.nombre)).toEqual(['Pedro Gómez', 'Laura Pérez', 'Ana Sin Deuda']);

    lista = (await get('/clientes?deben=1')).body;
    expect(lista.clientes).toHaveLength(2);
    lista = (await get('/clientes?orden=nombre')).body;
    expect(lista.clientes[0].nombre).toBe('Ana Sin Deuda');
    // Pedro nunca pagó y debe desde octubre: es el más atrasado.
    lista = (await get('/clientes?orden=antiguedad')).body;
    expect(lista.clientes[0].nombre).toBe('Pedro Gómez');

    expect((await get('/clientes?buscar=laura')).body.clientes.map((c) => c.nombre)).toEqual(['Laura Pérez']);
    expect((await get('/clientes?buscar=30123')).body.clientes.map((c) => c.nombre)).toEqual(['Laura Pérez']);
    expect((await get('/clientes?buscar=4449')).body.clientes.map((c) => c.nombre)).toEqual(['Ana Sin Deuda']);
    // Otro comercio no ve estos clientes.
    expect((await get('/clientes', B.token)).body.clientes).toEqual([]);
    expect((await get(`/clientes/${laura.id}`, B.token)).status).toBe(404);
  });

  test('anular una venta a cuenta devuelve la deuda', async () => {
    const venta = (await post('/ventas', { items: [item()], clienteId: pedro.id, pagos: [{ medioPagoId: cc(), monto: 10000 }] })).body;
    expect((await get(`/clientes/${pedro.id}`)).body.saldo).toBe(35000);
    const res = await post(`/ventas/${venta.id}/anular`, { motivo: 'Se cargó mal' });
    expect(res.status).toBe(200);
    const ficha = (await get(`/clientes/${pedro.id}`)).body;
    expect(ficha.saldo).toBe(25000);
    expect(ficha.movimientos[0]).toMatchObject({ tipo: 'anulacion', monto: -10000 });
  });

  test('un vendedor puede buscar clientes y vender a cuenta, pero no ver fichas ni cobrar', async () => {
    const token = await crearUsuarioConPermisos(A, ['vender', 'ver_productos'], 'cuentas-a');
    expect((await get('/clientes', token)).status).toBe(200);
    expect((await post('/ventas', { items: [item()], clienteId: laura.id, pagos: [{ medioPagoId: cc(), monto: 10000 }] }, token)).status).toBe(201);
    expect((await get(`/clientes/${laura.id}`, token)).status).toBe(403);
    expect((await post(`/clientes/${laura.id}/pagos`, { monto: 100, medioPagoId: medio('Efectivo').id }, token)).status).toBe(403);
  });
});
