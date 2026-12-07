const { app, request, sequelize, resetDb, crearComercioDePrueba, crearUsuarioConPermisos, auth, PASSWORD } = require('./helpers');

let A;
let B;
const get = (ruta, token = A.token) => request(app).get(`/api${ruta}`).set(auth(token));
const post = (ruta, body, token = A.token) => request(app).post(`/api${ruta}`).set(auth(token)).send(body);
const put = (ruta, body, token = A.token) => request(app).put(`/api${ruta}`).set(auth(token)).send(body);
const del = (ruta, token = A.token) => request(app).delete(`/api${ruta}`).set(auth(token));
const login = (slug, email, password) => request(app).post(`/api/c/${slug}/auth/login`).send({ email, password });

beforeAll(async () => {
  await resetDb();
  A = await crearComercioDePrueba('usuarios-a');
  B = await crearComercioDePrueba('usuarios-b');
});
afterAll(() => sequelize.close());

describe('quién puede gestionar usuarios', () => {
  test('el administrador ve su equipo y los permisos disponibles', async () => {
    const u = await get('/usuarios');
    expect(u.status).toBe(200);
    expect(u.body).toHaveLength(1);
    expect(u.body[0]).toMatchObject({ email: 'admin@usuarios-a.test', activo: true, rol: { nombre: 'Administrador', esAdmin: true } });
    expect(u.body[0].passwordHash).toBeUndefined();
    const r = await get('/roles');
    expect(r.body.roles[0]).toMatchObject({ esAdmin: true, usuarios: 1 });
    expect(r.body.permisos.map((p) => p.clave)).toContain('gestionar_usuarios');
  });

  test('un vendedor no entra a usuarios ni roles', async () => {
    const token = await crearUsuarioConPermisos(A, ['vender', 'ver_productos'], 'usuarios-a');
    expect((await get('/usuarios', token)).status).toBe(403);
    expect((await get('/roles', token)).status).toBe(403);
    expect((await post('/usuarios', { nombre: 'X' }, token)).status).toBe(403);
  });
});

describe('roles', () => {
  let rol;
  test('crea un rol con permisos y tope de descuento', async () => {
    const res = await post('/roles', { nombre: 'Vendedora', permisos: ['vender', 'ver_productos', 'manejar_caja'], topeDescuento: 10 });
    expect(res.status).toBe(201);
    rol = res.body;
    expect(rol).toMatchObject({ nombre: 'Vendedora', esAdmin: false, topeDescuento: 10, usuarios: 0 });
    expect(rol.permisos).toEqual(expect.arrayContaining(['vender', 'ver_productos', 'manejar_caja']));
  });

  test('rechaza permisos desconocidos, topes inválidos y nombres repetidos', async () => {
    expect((await post('/roles', { nombre: 'Raro', permisos: ['hackear'] })).status).toBe(400);
    expect((await post('/roles', { nombre: 'Raro', permisos: [], topeDescuento: 150 })).status).toBe(400);
    expect((await post('/roles', { nombre: '', permisos: [] })).status).toBe(400);
    const repetido = await post('/roles', { nombre: 'vendedora', permisos: [] });
    expect(repetido.status).toBe(409);
    expect(repetido.body.error.codigo).toBe('ROL_REPETIDO');
  });

  test('edita un rol y no deja tocar el de administrador', async () => {
    const res = await put(`/roles/${rol.id}`, { nombre: 'Vendedora', permisos: ['vender'], topeDescuento: null });
    expect(res.status).toBe(200);
    expect(res.body.permisos).toEqual(['vender']);
    expect(res.body.topeDescuento).toBeNull();
    const admin = (await get('/roles')).body.roles.find((r) => r.esAdmin);
    const intento = await put(`/roles/${admin.id}`, { nombre: 'Otro', permisos: [] });
    expect(intento.status).toBe(400);
    expect(intento.body.error.codigo).toBe('ROL_ADMIN');
    expect((await del(`/roles/${admin.id}`)).status).toBe(400);
  });

  test('no se ve ni se toca un rol de otro comercio', async () => {
    const rolB = (await get('/roles', B.token)).body.roles[0];
    expect((await put(`/roles/${rolB.id}`, { nombre: 'X', permisos: [] })).status).toBe(404);
    expect((await del(`/roles/${rolB.id}`)).status).toBe(404);
    expect((await post('/usuarios', { nombre: 'Intruso', email: 'i@x.com', password: PASSWORD, rolId: rolB.id })).status).toBe(400);
  });

  test('un rol con gente no se borra; uno vacío sí', async () => {
    const u = await post('/usuarios', { nombre: 'Lu', email: 'lu@usuarios-a.test', password: PASSWORD, rolId: rol.id });
    expect(u.status).toBe(201);
    const enUso = await del(`/roles/${rol.id}`);
    expect(enUso.status).toBe(409);
    expect(enUso.body.error.codigo).toBe('ROL_EN_USO');
    const vacio = await post('/roles', { nombre: 'Temporal', permisos: [] });
    expect((await del(`/roles/${vacio.body.id}`)).status).toBe(204);
  });
});

describe('usuarios', () => {
  let lu;
  let admin;
  beforeAll(async () => {
    const lista = (await get('/usuarios')).body;
    lu = lista.find((u) => u.email === 'lu@usuarios-a.test');
    admin = lista.find((u) => u.rol.esAdmin);
  });

  test('la persona nueva puede ingresar con su clave y solo hace lo de su rol', async () => {
    const ingreso = await login('usuarios-a', 'LU@usuarios-a.test', PASSWORD);
    expect(ingreso.status).toBe(200);
    const sesion = await get('/sesion', ingreso.body.token);
    expect(sesion.body.usuario.permisos).toEqual(['vender']);
    expect((await get('/usuarios', ingreso.body.token)).status).toBe(403);
  });

  test('valida email, clave corta y email repetido', async () => {
    const rolId = lu.rol.id;
    expect((await post('/usuarios', { nombre: 'Z', email: 'no-es-email', password: PASSWORD, rolId })).status).toBe(400);
    expect((await post('/usuarios', { nombre: 'Z', email: 'z@x.com', password: 'corta', rolId })).status).toBe(400);
    const repetido = await post('/usuarios', { nombre: 'Otra Lu', email: 'Lu@usuarios-a.test', password: PASSWORD, rolId });
    expect(repetido.status).toBe(409);
    expect(repetido.body.error.codigo).toBe('EMAIL_REPETIDO');
  });

  test('cambiar la clave: la vieja deja de servir', async () => {
    const res = await post(`/usuarios/${lu.id}/clave`, { password: 'otra-clave-muy-larga' });
    expect(res.status).toBe(200);
    expect((await login('usuarios-a', 'lu@usuarios-a.test', PASSWORD)).status).toBe(401);
    expect((await login('usuarios-a', 'lu@usuarios-a.test', 'otra-clave-muy-larga')).status).toBe(200);
    expect((await post(`/usuarios/${lu.id}/clave`, { password: 'corta' })).status).toBe(400);
  });

  test('dar de baja corta la sesión abierta; reactivar la devuelve', async () => {
    const token = (await login('usuarios-a', 'lu@usuarios-a.test', 'otra-clave-muy-larga')).body.token;
    expect((await get('/sesion', token)).status).toBe(200);
    expect((await put(`/usuarios/${lu.id}`, { activo: false })).status).toBe(200);
    expect((await get('/sesion', token)).status).toBe(401);
    expect((await login('usuarios-a', 'lu@usuarios-a.test', 'otra-clave-muy-larga')).status).toBe(401);
    expect((await put(`/usuarios/${lu.id}`, { activo: true })).status).toBe(200);
    expect((await get('/sesion', token)).status).toBe(200);
  });

  test('cambiar el rol de una persona cambia lo que puede hacer', async () => {
    const roles = (await get('/roles')).body.roles;
    const conCaja = await post('/roles', { nombre: 'Encargada', permisos: ['vender', 'manejar_caja', 'ver_productos'] });
    const res = await put(`/usuarios/${lu.id}`, { rolId: conCaja.body.id, nombre: 'Lucía' });
    expect(res.body).toMatchObject({ nombre: 'Lucía', rol: { nombre: 'Encargada' } });
    expect(roles.length).toBeGreaterThan(1);
    const token = (await login('usuarios-a', 'lu@usuarios-a.test', 'otra-clave-muy-larga')).body.token;
    expect((await get('/sesion', token)).body.usuario.permisos).toEqual(expect.arrayContaining(['manejar_caja']));
  });

  test('no te dejás sin administrador: ni vos solo ni el último', async () => {
    const aMismo = await put(`/usuarios/${admin.id}`, { activo: false });
    expect(aMismo.status).toBe(400);
    expect(aMismo.body.error.codigo).toBe('AUTO_BAJA');
    const rolLu = (await get('/roles')).body.roles.find((r) => !r.esAdmin);
    expect((await put(`/usuarios/${admin.id}`, { rolId: rolLu.id })).body.error.codigo).toBe('AUTO_BAJA');

    // Con un segundo admin activo, el primero puede dar de baja al segundo salvo que sea el único.
    const rolAdmin = (await get('/roles')).body.roles.find((r) => r.esAdmin);
    const otro = await post('/usuarios', { nombre: 'Socio', email: 'socio@usuarios-a.test', password: PASSWORD, rolId: rolAdmin.id });
    const tokenSocio = (await login('usuarios-a', 'socio@usuarios-a.test', PASSWORD)).body.token;
    expect((await put(`/usuarios/${admin.id}`, { activo: false }, tokenSocio)).status).toBe(200);
    // Ahora el socio es el único admin activo: nadie puede dejarlo sin rol.
    const ultimo = await put(`/usuarios/${otro.body.id}`, { activo: false }, tokenSocio);
    expect(ultimo.status).toBe(400);
  });

  test('no se edita a alguien de otro comercio', async () => {
    const socio = (await login('usuarios-a', 'socio@usuarios-a.test', PASSWORD)).body.token;
    const deB = (await get('/usuarios', B.token)).body[0];
    expect((await put(`/usuarios/${deB.id}`, { nombre: 'Hackeado' }, socio)).status).toBe(404);
    expect((await post(`/usuarios/${deB.id}/clave`, { password: 'una-clave-larga-1' }, socio)).status).toBe(404);
  });
});
