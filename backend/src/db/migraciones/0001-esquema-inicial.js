const { DataTypes } = require('sequelize');

/**
 * Esquema inicial. Todo lo que pertenece a un comercio lleva `comercioId`
 * (separación de datos por comercio). Nada está atado a un rubro: "Talle"
 * y "Color" son los nombres que este comercio le da a sus dos atributos de
 * variante (atributo1Nombre / atributo2Nombre).
 */
const id = () => ({ type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true });
const fechas = () => ({
  createdAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  updatedAt: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
});
const ref = (tabla, { nulo = false, onDelete = 'RESTRICT' } = {}) => ({
  type: tabla === 'comercios' ? DataTypes.UUID : DataTypes.INTEGER,
  allowNull: nulo,
  references: { model: tabla, key: 'id' },
  onDelete,
  onUpdate: 'CASCADE',
});

async function up({ context: qi }) {
  await qi.createTable('comercios', {
    id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
    nombre: { type: DataTypes.STRING(120), allowNull: false },
    slug: { type: DataTypes.STRING(60), allowNull: false, unique: true },
    rubro: { type: DataTypes.STRING(60), allowNull: true },
    estado: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'activo' },
    // Numeración correlativa propia de cada comercio para los modelos.
    proximoNumeroModelo: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    digitosModelo: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 4 },
    // Nombres visibles de los dos atributos de variante (null = no se usa).
    atributo1Nombre: { type: DataTypes.STRING(30), allowNull: true },
    atributo2Nombre: { type: DataTypes.STRING(30), allowNull: true },
    ...fechas(),
  });

  await qi.createTable('comercio_funcionalidades', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    clave: { type: DataTypes.STRING(60), allowNull: false },
    habilitada: { type: DataTypes.BOOLEAN, allowNull: false },
    ...fechas(),
  });
  await qi.addIndex('comercio_funcionalidades', ['comercioId', 'clave'], { unique: true });

  await qi.createTable('roles', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    nombre: { type: DataTypes.STRING(60), allowNull: false },
    esAdmin: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    permisos: { type: DataTypes.JSONB, allowNull: false, defaultValue: [] },
    // Porcentaje máximo de descuento que puede aplicar (null = sin tope).
    topeDescuento: { type: DataTypes.DECIMAL(5, 2), allowNull: true },
    ...fechas(),
  });
  await qi.addIndex('roles', ['comercioId', 'nombre'], { unique: true });

  await qi.createTable('usuarios', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    rolId: ref('roles'),
    nombre: { type: DataTypes.STRING(80), allowNull: false },
    email: { type: DataTypes.STRING(120), allowNull: false },
    passwordHash: { type: DataTypes.STRING(100), allowNull: false },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ultimoLogin: { type: DataTypes.DATE, allowNull: true },
    ...fechas(),
  });
  await qi.addIndex('usuarios', ['comercioId', 'email'], { unique: true });

  await qi.createTable('tipos_producto', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    nombre: { type: DataTypes.STRING(60), allowNull: false },
    orden: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });

  await qi.createTable('caracteristicas', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    nombre: { type: DataTypes.STRING(60), allowNull: false },
    // false = se elige UNA opción (ej. Cuello); true = varias (ej. Detalles).
    multiple: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    orden: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });

  await qi.createTable('opciones_caracteristica', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    caracteristicaId: ref('caracteristicas', { onDelete: 'CASCADE' }),
    nombre: { type: DataTypes.STRING(60), allowNull: false },
    orden: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });

  // Qué características se ofrecen para cada tipo de producto.
  await qi.createTable('tipo_caracteristicas', {
    id: id(),
    tipoId: ref('tipos_producto', { onDelete: 'CASCADE' }),
    caracteristicaId: ref('caracteristicas', { onDelete: 'CASCADE' }),
    orden: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    // Si la opción elegida se usa para armar el nombre automático.
    enNombre: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });
  await qi.addIndex('tipo_caracteristicas', ['tipoId', 'caracteristicaId'], { unique: true });

  // Valores de los atributos de variante (ej. atributo 1 = talles, 2 = colores).
  await qi.createTable('valores_atributo', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    atributo: { type: DataTypes.SMALLINT, allowNull: false },
    nombre: { type: DataTypes.STRING(40), allowNull: false },
    // Parte del código de la variante (ej. "M", "42", "N").
    codigo: { type: DataTypes.STRING(4), allowNull: false },
    // Color para mostrar en pantalla (opcional).
    colorHex: { type: DataTypes.STRING(7), allowNull: true },
    orden: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });
  await qi.addIndex('valores_atributo', ['comercioId', 'atributo', 'codigo'], { unique: true });

  await qi.createTable('modelos', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    numero: { type: DataTypes.INTEGER, allowNull: false },
    tipoId: ref('tipos_producto'),
    nombre: { type: DataTypes.STRING(160), allowNull: false },
    // true = el nombre se recalcula solo al cambiar tipo o características.
    nombreAuto: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    precio: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    costo: { type: DataTypes.DECIMAL(12, 2), allowNull: true },
    ubicacion: { type: DataTypes.STRING(80), allowNull: true },
    notas: { type: DataTypes.TEXT, allowNull: true },
    // Nunca se borra un modelo: se desactiva.
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    creadoPorId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    ...fechas(),
  });
  await qi.addIndex('modelos', ['comercioId', 'numero'], { unique: true });

  await qi.createTable('modelo_opciones', {
    id: id(),
    modeloId: ref('modelos', { onDelete: 'CASCADE' }),
    opcionId: ref('opciones_caracteristica', { onDelete: 'CASCADE' }),
    ...fechas(),
  });
  await qi.addIndex('modelo_opciones', ['modeloId', 'opcionId'], { unique: true });
  await qi.addIndex('modelo_opciones', ['opcionId']);

  await qi.createTable('fotos', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    modeloId: ref('modelos', { onDelete: 'CASCADE' }),
    // Identificador del archivo en el almacenamiento (disco o servicio externo).
    clave: { type: DataTypes.STRING(200), allowNull: false },
    orden: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    ...fechas(),
  });
  await qi.addIndex('fotos', ['modeloId']);

  await qi.createTable('variantes', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    modeloId: ref('modelos', { onDelete: 'CASCADE' }),
    valor1Id: ref('valores_atributo', { nulo: true }),
    valor2Id: ref('valores_atributo', { nulo: true }),
    codigo: { type: DataTypes.STRING(20), allowNull: false },
    // Código sin ceros ni guion, para buscar (ej. "147MN").
    codigoBusqueda: { type: DataTypes.STRING(20), allowNull: false },
    // Copia del saldo del historial de movimientos (se actualiza en la misma transacción).
    stock: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });
  await qi.addIndex('variantes', ['comercioId', 'codigo'], { unique: true });
  await qi.addIndex('variantes', ['comercioId', 'codigoBusqueda']);
  await qi.addIndex('variantes', ['modeloId']);

  await qi.createTable('ventas', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    usuarioId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    // 'local' o 'online' (la tienda online, más adelante).
    canal: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'local' },
    estado: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'confirmada' },
    total: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    ...fechas(),
  });
  await qi.addIndex('ventas', ['comercioId', 'createdAt']);

  await qi.createTable('venta_items', {
    id: id(),
    ventaId: ref('ventas', { onDelete: 'CASCADE' }),
    varianteId: ref('variantes'),
    // Copia de cómo se llamaba y cuánto valía al momento de vender.
    descripcion: { type: DataTypes.STRING(200), allowNull: false },
    codigo: { type: DataTypes.STRING(20), allowNull: false },
    cantidad: { type: DataTypes.INTEGER, allowNull: false },
    precioUnitario: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    subtotal: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
    ...fechas(),
  });
  await qi.addIndex('venta_items', ['ventaId']);

  // El historial de movimientos ES el stock. variantes.stock es solo una copia rápida.
  await qi.createTable('movimientos_stock', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    varianteId: ref('variantes', { onDelete: 'CASCADE' }),
    // 'carga' | 'venta' | 'devolucion' | 'ajuste'
    tipo: { type: DataTypes.STRING(20), allowNull: false },
    cantidad: { type: DataTypes.INTEGER, allowNull: false },
    stockResultante: { type: DataTypes.INTEGER, allowNull: false },
    usuarioId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    ventaId: ref('ventas', { nulo: true, onDelete: 'SET NULL' }),
    nota: { type: DataTypes.STRING(200), allowNull: true },
    ...fechas(),
  });
  await qi.addIndex('movimientos_stock', ['varianteId', 'createdAt']);
  await qi.addIndex('movimientos_stock', ['comercioId', 'createdAt']);
}

async function down({ context: qi }) {
  const tablas = [
    'movimientos_stock',
    'venta_items',
    'ventas',
    'variantes',
    'fotos',
    'modelo_opciones',
    'modelos',
    'valores_atributo',
    'tipo_caracteristicas',
    'opciones_caracteristica',
    'caracteristicas',
    'tipos_producto',
    'usuarios',
    'roles',
    'comercio_funcionalidades',
    'comercios',
  ];
  for (const t of tablas) await qi.dropTable(t);
}

module.exports = { up, down };
