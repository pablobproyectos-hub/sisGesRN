const { app, request, sequelize, resetDb, crearComercioDePrueba, crearUsuarioConPermisos, auth, PASSWORD } = require('./helpers');

let A; // comercio principal
let B; // otro comercio (para probar que no se mezclan)

beforeAll(async () => {
  await resetDb();
  A = await crearComercioDePrueba('local-a');
  B = await crearComercioDePrueba('local-b');
});

afterAll(() => sequelize.close());

async function crearRemera(datos, extra = {}) {
  const res = await request(app)
    .post('/api/modelos')
    .set(auth(datos.token))
    .send({
      tipoId: datos.tipos.remera.id,
      precio: 15000,
      opciones: [datos.op.cuelloV.id, datos.op.brillos.id],
      cantidades: [
        { valor1Id: datos.v.M.id, valor2Id: datos.v.negro.id, cantidad: 5 },
        { valor1Id: datos.v.M.id, valor2Id: datos.v.blanco.id, cantidad: 2 },
        { valor1Id: datos.v.L.id, valor2Id: datos.v.negro.id, cantidad: 0 },
      ],
      ...extra,
    });
  expect(res.status).toBe(201);
  return (await request(app).get(`/api/modelos/${res.body.id}`).set(auth(datos.token))).body;
}

describe('login y sesión', () => {
  test('login correcto da token y la sesión trae permisos', async () => {
    expect(A.token).toBeTruthy();
    const res = await request(app).get('/api/sesion').set(auth(A.token));
    expect(res.status).toBe(200);
    expect(res.body.comercio.slug).toBe('local-a');
    expect(res.body.usuario.permisos).toContain('cambiar_precios');
    expect(res.body.funcionalidades.tienda_online).toBe(false);
  });

  test('contraseña incorrecta: 401', async () => {
    const res = await request(app).post('/api/c/local-a/auth/login').send({ email: 'admin@local-a.test', password: 'mala-clave-1' });
    expect(res.status).toBe(401);
    expect(res.body.error.codigo).toBe('CREDENCIALES_INVALIDAS');
  });

  test('el usuario de un comercio no entra por el link de otro', async () => {
    const res = await request(app).post('/api/c/local-b/auth/login').send({ email: 'admin@local-a.test', password: PASSWORD });
    expect(res.status).toBe(401);
  });

  test('sin token: 401', async () => {
    expect((await request(app).get('/api/modelos')).status).toBe(401);
  });

  test('se puede tener varias sesiones abiertas a la vez', async () => {
    const otra = await request(app).post('/api/c/local-a/auth/login').send({ email: 'admin@local-a.test', password: PASSWORD });
    expect((await request(app).get('/api/sesion').set(auth(otra.body.token))).status).toBe(200);
    expect((await request(app).get('/api/sesion').set(auth(A.token))).status).toBe(200);
  });
});

describe('productos', () => {
  let ficha;
  beforeAll(async () => {
    ficha = await crearRemera(A);
  });

  test('arma número correlativo, códigos, nombre y stock', () => {
    expect(ficha.codigoBase).toBe('0001');
    expect(ficha.nombre).toBe('Remera cuello V con brillos');
    const codigos = ficha.variantes.map((v) => v.codigo).sort();
    expect(codigos).toEqual(['0001-LN', '0001-MB', '0001-MN']);
    expect(ficha.variantes.find((v) => v.codigo === '0001-MN').stock).toBe(5);
    expect(ficha.stockTotal).toBe(7);
  });

  test('cada comercio tiene su propia numeración', async () => {
    const deB = await crearRemera(B);
    expect(deB.codigoBase).toBe('0001');
  });

  test('un comercio no ve los productos de otro', async () => {
    expect((await request(app).get(`/api/modelos/${ficha.id}`).set(auth(B.token))).status).toBe(404);
    const lista = await request(app).get('/api/modelos').set(auth(B.token));
    expect(lista.body.resultados.every((m) => m.id !== ficha.id)).toBe(true);
  });

  test('no se puede elegir dos opciones en una característica de elección única', async () => {
    const res = await request(app)
      .post('/api/modelos')
      .set(auth(A.token))
      .send({ tipoId: A.tipos.remera.id, precio: 1, opciones: [A.op.cuelloV.id, A.op.cuelloRedondo.id], cantidades: [{ valor1Id: A.v.S.id, valor2Id: A.v.negro.id, cantidad: 1 }] });
    expect(res.status).toBe(400);
  });

  test('no acepta opciones de otro comercio', async () => {
    const res = await request(app)
      .post('/api/modelos')
      .set(auth(A.token))
      .send({ tipoId: A.tipos.remera.id, precio: 1, opciones: [B.op.cuelloV.id], cantidades: [{ valor1Id: A.v.S.id, valor2Id: A.v.negro.id, cantidad: 1 }] });
    expect(res.status).toBe(400);
  });

  test('duplicar crea un modelo nuevo con las mismas combinaciones y stock 0', async () => {
    const res = await request(app).post(`/api/modelos/${ficha.id}/duplicar`).set(auth(A.token));
    expect(res.status).toBe(201);
    const copia = (await request(app).get(`/api/modelos/${res.body.id}`).set(auth(A.token))).body;
    expect(copia.codigoBase).not.toBe(ficha.codigoBase);
    expect(copia.variantes).toHaveLength(3);
    expect(copia.stockTotal).toBe(0);
    expect(copia.precio).toBe(15000);
  });

  test('editar características recalcula el nombre automático', async () => {
    const res = await request(app)
      .put(`/api/modelos/${ficha.id}`)
      .set(auth(A.token))
      .send({ opciones: [A.op.cuelloRedondo.id, A.op.brillos.id, A.op.flecos.id], ubicacion: 'Perchero 3' });
    expect(res.status).toBe(200);
    expect(res.body.nombre).toBe('Remera cuello redondo con brillos con flecos');
    expect(res.body.ubicacion).toBe('Perchero 3');
  });
});

describe('búsqueda y filtros', () => {
  let x; // remera cuello V brillos: M negro 3, L blanco 1
  let y; // remera cuello redondo brillos+flecos: S negro 2
  let z; // pantalón: M blanco 0 (sin stock)
  let C;

  const crear = async (tipoId, opciones, cantidades, precio = 10000) => {
    const r = await request(app).post('/api/modelos').set(auth(C.token)).send({ tipoId, precio, opciones, cantidades });
    expect(r.status).toBe(201);
    return r.body.id;
  };
  const buscar = async (query) => (await request(app).get('/api/modelos').query(query).set(auth(C.token))).body;
  const ids = (r) => r.resultados.map((m) => m.id).sort();

  beforeAll(async () => {
    C = await crearComercioDePrueba('local-busqueda');
    x = await crear(C.tipos.remera.id, [C.op.cuelloV.id, C.op.brillos.id], [
      { valor1Id: C.v.M.id, valor2Id: C.v.negro.id, cantidad: 3 },
      { valor1Id: C.v.L.id, valor2Id: C.v.blanco.id, cantidad: 1 },
    ]);
    y = await crear(C.tipos.remera.id, [C.op.cuelloRedondo.id, C.op.brillos.id, C.op.flecos.id], [
      { valor1Id: C.v.S.id, valor2Id: C.v.negro.id, cantidad: 2 },
    ], 20000);
    z = await crear(C.tipos.pantalon.id, [], [{ valor1Id: C.v.M.id, valor2Id: C.v.blanco.id, cantidad: 0 }]);
  });

  test('por defecto muestra solo lo que tiene stock', async () => {
    expect(ids(await buscar({}))).toEqual([x, y].sort());
    expect(ids(await buscar({ conStock: '0' }))).toEqual([x, y, z].sort());
  });

  test('por código, escrito de varias formas', async () => {
    for (const q of ['0001-MN', '1mn', '1 MN', '0001mn']) {
      const r = await buscar({ q });
      expect(ids(r)).toEqual([x]);
      expect(r.resultados[0].varianteBuscada.codigo).toBe('0001-MN');
    }
    expect(ids(await buscar({ q: '2' }))).toEqual([y]); // solo el número: todo el modelo
  });

  test('por texto en el nombre', async () => {
    expect(ids(await buscar({ q: 'flecos' }))).toEqual([y]);
    expect(ids(await buscar({ q: 'remera brillos' }))).toEqual([x, y].sort());
  });

  test('dos talles: cualquiera de los dos', async () => {
    expect(ids(await buscar({ v1: `${C.v.S.id},${C.v.L.id}` }))).toEqual([x, y].sort());
    expect(ids(await buscar({ v1: `${C.v.S.id}` }))).toEqual([y]);
  });

  test('talle y color sobre la misma variante con stock', async () => {
    // x tiene M negro y L blanco: "M blanco" no existe
    expect(ids(await buscar({ v1: `${C.v.M.id}`, v2: `${C.v.blanco.id}` }))).toEqual([]);
    expect(ids(await buscar({ v1: `${C.v.M.id}`, v2: `${C.v.negro.id}` }))).toEqual([x]);
  });

  test('dos detalles (elección múltiple): tiene que tener ambos', async () => {
    expect(ids(await buscar({ opciones: `${C.op.brillos.id},${C.op.flecos.id}` }))).toEqual([y]);
    expect(ids(await buscar({ opciones: `${C.op.brillos.id}` }))).toEqual([x, y].sort());
  });

  test('dos opciones de elección única: cualquiera', async () => {
    expect(ids(await buscar({ opciones: `${C.op.cuelloV.id},${C.op.cuelloRedondo.id}` }))).toEqual([x, y].sort());
  });

  test('filtros distintos se cumplen todos', async () => {
    expect(ids(await buscar({ tipos: `${C.tipos.remera.id}`, opciones: `${C.op.cuelloV.id}`, v2: `${C.v.negro.id}` }))).toEqual([x]);
    expect(ids(await buscar({ precioMin: 15000 }))).toEqual([y]);
  });

  test('cuenta resultados por opción', async () => {
    const r = await buscar({ v2: `${C.v.negro.id}` });
    expect(r.conteos.tipos[C.tipos.remera.id]).toBe(2);
    expect(r.conteos.tipos[C.tipos.pantalon.id]).toBeUndefined();
    expect(r.conteos.v1[C.v.M.id]).toBe(1);
    expect(r.conteos.v1[C.v.S.id]).toBe(1);
    expect(r.conteos.v1[C.v.L.id]).toBeUndefined(); // L solo en blanco
    // color: no se filtra a sí mismo (muestra cuántos habría en blanco)
    expect(r.conteos.v2[C.v.blanco.id]).toBe(1);
    expect(r.conteos.opciones[C.op.flecos.id]).toBe(1);
  });

  test('resolver código escaneado', async () => {
    const r = await request(app).get('/api/variantes/codigo/0001-mn').set(auth(C.token));
    expect(r.body).toHaveLength(1);
    expect(r.body[0].stock).toBe(3);
    expect(r.body[0].detalle).toBe('M · Negro');
  });
});

describe('stock y ventas', () => {
  let ficha;
  let mn;
  beforeAll(async () => {
    ficha = await crearRemera(A);
    mn = ficha.variantes.find((v) => v.valor1.codigo === 'M' && v.valor2.codigo === 'N');
  });

  test('vender descuenta stock y deja el movimiento con el usuario', async () => {
    const res = await request(app).post('/api/ventas').set(auth(A.token)).send({ items: [{ varianteId: mn.id, cantidad: 2 }] });
    expect(res.status).toBe(201);
    expect(res.body.total).toBe(30000);
    const despues = (await request(app).get(`/api/modelos/${ficha.id}`).set(auth(A.token))).body;
    expect(despues.variantes.find((v) => v.id === mn.id).stock).toBe(3);
    const movs = (await request(app).get(`/api/modelos/${ficha.id}/movimientos`).set(auth(A.token))).body;
    const venta = movs.find((m) => m.tipo === 'venta');
    expect(venta.cantidad).toBe(-2);
    expect(venta.stockResultante).toBe(3);
    expect(venta.usuario).toBe('Dueña');
  });

  test('no deja vender más de lo que hay', async () => {
    const res = await request(app).post('/api/ventas').set(auth(A.token)).send({ items: [{ varianteId: mn.id, cantidad: 50 }] });
    expect(res.status).toBe(409);
    expect(res.body.error.codigo).toBe('STOCK_INSUFICIENTE');
    const despues = (await request(app).get(`/api/modelos/${ficha.id}`).set(auth(A.token))).body;
    expect(despues.variantes.find((v) => v.id === mn.id).stock).toBe(3); // no cambió nada
  });

  test('no se puede vender un producto de otro comercio', async () => {
    const res = await request(app).post('/api/ventas').set(auth(B.token)).send({ items: [{ varianteId: mn.id, cantidad: 1 }] });
    expect(res.status).toBe(404);
  });

  test('ventas simultáneas no dejan el stock negativo', async () => {
    // quedan 3: cinco ventas de 1 a la vez -> 3 pasan, 2 fallan
    const resultados = await Promise.all(
      Array.from({ length: 5 }, () => request(app).post('/api/ventas').set(auth(A.token)).send({ items: [{ varianteId: mn.id, cantidad: 1 }] }))
    );
    expect(resultados.filter((r) => r.status === 201)).toHaveLength(3);
    const despues = (await request(app).get(`/api/modelos/${ficha.id}`).set(auth(A.token))).body;
    expect(despues.variantes.find((v) => v.id === mn.id).stock).toBe(0);
  });

  test('ajuste: se indica lo que hay y registra la diferencia', async () => {
    const res = await request(app).post('/api/stock/movimientos').set(auth(A.token)).send({ varianteId: mn.id, tipo: 'ajuste', stockNuevo: 4, nota: 'Conteo' });
    expect(res.status).toBe(201);
    expect(res.body.stock).toBe(4);
  });

  test('cargar mercadería con la grilla suma stock y crea combinaciones nuevas', async () => {
    const res = await request(app)
      .post(`/api/modelos/${ficha.id}/stock`)
      .set(auth(A.token))
      .send({ cantidades: [{ valor1Id: A.v.M.id, valor2Id: A.v.negro.id, cantidad: 1 }, { valor1Id: A.v.S.id, valor2Id: A.v.blanco.id, cantidad: 3 }] });
    expect(res.status).toBe(200);
    expect(res.body.variantes.find((v) => v.id === mn.id).stock).toBe(5);
    expect(res.body.variantes.find((v) => v.codigo.endsWith('-SB')).stock).toBe(3);
  });
});

describe('permisos (preparado para varios usuarios)', () => {
  let tokenVendedor;
  let ficha;
  beforeAll(async () => {
    ficha = await crearRemera(A);
    tokenVendedor = await crearUsuarioConPermisos(A, ['ver_productos', 'vender'], 'local-a');
  });

  test('un vendedor ve y vende pero no cambia precios ni ve costos', async () => {
    const vista = await request(app).get(`/api/modelos/${ficha.id}`).set(auth(tokenVendedor));
    expect(vista.status).toBe(200);
    expect(vista.body).not.toHaveProperty('costo');
    expect((await request(app).put(`/api/modelos/${ficha.id}`).set(auth(tokenVendedor)).send({ precio: 1 })).status).toBe(403);
    expect((await request(app).post('/api/stock/movimientos').set(auth(tokenVendedor)).send({ varianteId: ficha.variantes[0].id, tipo: 'ajuste', stockNuevo: 99 })).status).toBe(403);
    const venta = await request(app).post('/api/ventas').set(auth(tokenVendedor)).send({ items: [{ varianteId: ficha.variantes[0].id, cantidad: 1 }] });
    expect(venta.status).toBe(201);
  });
});

describe('configuración del catálogo', () => {
  test('agregar talle nuevo y no dejar cambiar un código en uso', async () => {
    const nuevo = await request(app).post('/api/catalogo/valores').set(auth(A.token)).send({ atributo: 1, nombre: 'XL', codigo: 'xl' });
    expect(nuevo.status).toBe(201);
    expect(nuevo.body.codigo).toBe('XL');
    const enUso = await request(app).put(`/api/catalogo/valores/${A.v.M.id}`).set(auth(A.token)).send({ codigo: 'MM' });
    expect(enUso.status).toBe(409);
  });

  test('crear característica con opciones y asignarla a un tipo', async () => {
    const car = await request(app).post('/api/catalogo/caracteristicas').set(auth(A.token)).send({ nombre: 'Manga', opcionesNuevas: ['Manga corta', 'Manga larga'] });
    expect(car.status).toBe(201);
    const tipo = await request(app)
      .put(`/api/catalogo/tipos/${A.tipos.remera.id}`)
      .set(auth(A.token))
      .send({ caracteristicas: [{ caracteristicaId: A.car.cuello.id }, { caracteristicaId: car.body.id }] });
    expect(tipo.status).toBe(200);
    const cfg = (await request(app).get('/api/catalogo').set(auth(A.token))).body;
    expect(cfg.tipos.find((t) => t.id === A.tipos.remera.id).caracteristicas).toHaveLength(2);
    expect(cfg.atributos.map((a) => a.nombre)).toEqual(['Talle', 'Color']);
  });

  test('plantillas, copia de tipos, opciones repetidas y talles por tipo', async () => {
    const lista = (await request(app).get('/api/catalogo/plantillas').set(auth(A.token))).body;
    expect(lista.map((p) => p.clave)).toContain('campera');
    const r = await request(app).post('/api/catalogo/plantillas/campera').set(auth(A.token));
    expect(r.status).toBe(201);
    expect((await request(app).post('/api/catalogo/plantillas/campera').set(auth(A.token))).status).toBe(409);
    const cfg = (await request(app).get('/api/catalogo').set(auth(A.token))).body;
    const campera = cfg.tipos.find((t) => t.id === r.body.id);
    expect(campera.caracteristicas.length).toBe(3);
    expect(campera.talles).toContain(A.v.M.id);
    const copia = await request(app).post(`/api/catalogo/tipos/${campera.id}/duplicar`).set(auth(A.token)).send({ nombre: 'Campera de abrigo' });
    expect(copia.status).toBe(201);
    const cfg2 = (await request(app).get('/api/catalogo').set(auth(A.token))).body;
    expect(cfg2.tipos.find((t) => t.id === copia.body.id)).toMatchObject({ talles: campera.talles });
    const calce = cfg2.caracteristicas.find((c) => c.nombre === 'Calce');
    const antes = calce.opciones.length;
    await request(app).put(`/api/catalogo/caracteristicas/${calce.id}`).set(auth(A.token)).send({ opcionesNuevas: ['regular', 'Oversize', 'oversize'] });
    const cfg3 = (await request(app).get('/api/catalogo').set(auth(A.token))).body;
    expect(cfg3.caracteristicas.find((c) => c.id === calce.id).opciones.length).toBe(antes + 1);
    const talles = await request(app).put(`/api/catalogo/tipos/${campera.id}`).set(auth(A.token)).send({ talles: [A.v.M.id] });
    expect(talles.status).toBe(200);
    expect((await request(app).put(`/api/catalogo/tipos/${campera.id}`).set(auth(A.token)).send({ talles: [999999] })).status).toBe(400);
  });
});
