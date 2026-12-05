const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

/**
 * Modelos de Sequelize. El esquema real lo crean las migraciones
 * (db/migraciones); acá solo se describe para poder consultarlo.
 */
const definir = (nombre, tabla, campos) => sequelize.define(nombre, campos, { tableName: tabla });
const Comercio = definir('Comercio', 'comercios', {
  id: { type: DataTypes.UUID, primaryKey: true, defaultValue: DataTypes.UUIDV4 },
  nombre: DataTypes.STRING,
  slug: DataTypes.STRING,
  rubro: DataTypes.STRING,
  estado: { type: DataTypes.STRING, defaultValue: 'activo' },
  proximoNumeroModelo: { type: DataTypes.INTEGER, defaultValue: 1 },
  digitosModelo: { type: DataTypes.INTEGER, defaultValue: 4 },
  atributo1Nombre: DataTypes.STRING,
  atributo2Nombre: DataTypes.STRING,
});

const ComercioFuncionalidad = definir('ComercioFuncionalidad', 'comercio_funcionalidades', {
  comercioId: DataTypes.UUID,
  clave: DataTypes.STRING,
  habilitada: DataTypes.BOOLEAN,
});

const Rol = definir('Rol', 'roles', {
  comercioId: DataTypes.UUID,
  nombre: DataTypes.STRING,
  esAdmin: { type: DataTypes.BOOLEAN, defaultValue: false },
  permisos: { type: DataTypes.JSONB, defaultValue: [] },
  topeDescuento: DataTypes.DECIMAL(5, 2),
});

const Usuario = definir('Usuario', 'usuarios', {
  comercioId: DataTypes.UUID,
  rolId: DataTypes.INTEGER,
  nombre: DataTypes.STRING,
  email: DataTypes.STRING,
  passwordHash: DataTypes.STRING,
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
  ultimoLogin: DataTypes.DATE,
});

const TipoProducto = definir('TipoProducto', 'tipos_producto', {
  comercioId: DataTypes.UUID,
  nombre: DataTypes.STRING,
  orden: { type: DataTypes.INTEGER, defaultValue: 0 },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const Caracteristica = definir('Caracteristica', 'caracteristicas', {
  comercioId: DataTypes.UUID,
  nombre: DataTypes.STRING,
  multiple: { type: DataTypes.BOOLEAN, defaultValue: false },
  orden: { type: DataTypes.INTEGER, defaultValue: 0 },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const OpcionCaracteristica = definir('OpcionCaracteristica', 'opciones_caracteristica', {
  comercioId: DataTypes.UUID,
  caracteristicaId: DataTypes.INTEGER,
  nombre: DataTypes.STRING,
  orden: { type: DataTypes.INTEGER, defaultValue: 0 },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const TipoCaracteristica = definir('TipoCaracteristica', 'tipo_caracteristicas', {
  tipoId: DataTypes.INTEGER,
  caracteristicaId: DataTypes.INTEGER,
  orden: { type: DataTypes.INTEGER, defaultValue: 0 },
  enNombre: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const ValorAtributo = definir('ValorAtributo', 'valores_atributo', {
  comercioId: DataTypes.UUID,
  atributo: DataTypes.SMALLINT,
  nombre: DataTypes.STRING,
  codigo: DataTypes.STRING,
  colorHex: DataTypes.STRING,
  orden: { type: DataTypes.INTEGER, defaultValue: 0 },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const Modelo = definir('Modelo', 'modelos', {
  comercioId: DataTypes.UUID,
  numero: DataTypes.INTEGER,
  tipoId: DataTypes.INTEGER,
  nombre: DataTypes.STRING,
  nombreAuto: { type: DataTypes.BOOLEAN, defaultValue: true },
  precio: DataTypes.DECIMAL(12, 2),
  costo: DataTypes.DECIMAL(12, 2),
  ubicacion: DataTypes.STRING,
  notas: DataTypes.TEXT,
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
  creadoPorId: DataTypes.INTEGER,
});

const ModeloOpcion = definir('ModeloOpcion', 'modelo_opciones', {
  modeloId: DataTypes.INTEGER,
  opcionId: DataTypes.INTEGER,
});

const Foto = definir('Foto', 'fotos', {
  comercioId: DataTypes.UUID,
  modeloId: DataTypes.INTEGER,
  clave: DataTypes.STRING,
  orden: { type: DataTypes.INTEGER, defaultValue: 0 },
});

const Variante = definir('Variante', 'variantes', {
  comercioId: DataTypes.UUID,
  modeloId: DataTypes.INTEGER,
  valor1Id: DataTypes.INTEGER,
  valor2Id: DataTypes.INTEGER,
  codigo: DataTypes.STRING,
  codigoBusqueda: DataTypes.STRING,
  stock: { type: DataTypes.INTEGER, defaultValue: 0 },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const Venta = definir('Venta', 'ventas', {
  comercioId: DataTypes.UUID,
  usuarioId: DataTypes.INTEGER,
  canal: { type: DataTypes.STRING, defaultValue: 'local' },
  estado: { type: DataTypes.STRING, defaultValue: 'confirmada' },
  total: DataTypes.DECIMAL(12, 2),
});

const VentaItem = definir('VentaItem', 'venta_items', {
  ventaId: DataTypes.INTEGER,
  varianteId: DataTypes.INTEGER,
  descripcion: DataTypes.STRING,
  codigo: DataTypes.STRING,
  cantidad: DataTypes.INTEGER,
  precioUnitario: DataTypes.DECIMAL(12, 2),
  subtotal: DataTypes.DECIMAL(12, 2),
});

const MovimientoStock = definir('MovimientoStock', 'movimientos_stock', {
  comercioId: DataTypes.UUID,
  varianteId: DataTypes.INTEGER,
  tipo: DataTypes.STRING,
  cantidad: DataTypes.INTEGER,
  stockResultante: DataTypes.INTEGER,
  usuarioId: DataTypes.INTEGER,
  ventaId: DataTypes.INTEGER,
  nota: DataTypes.STRING,
});

// --- Relaciones -------------------------------------------------------------
Usuario.belongsTo(Rol, { foreignKey: 'rolId', as: 'rol' });
Usuario.belongsTo(Comercio, { foreignKey: 'comercioId', as: 'comercio' });

Caracteristica.hasMany(OpcionCaracteristica, { foreignKey: 'caracteristicaId', as: 'opciones' });
TipoProducto.hasMany(TipoCaracteristica, { foreignKey: 'tipoId', as: 'caracteristicas' });

Modelo.belongsTo(TipoProducto, { foreignKey: 'tipoId', as: 'tipo' });
Modelo.hasMany(Variante, { foreignKey: 'modeloId', as: 'variantes' });
Modelo.hasMany(Foto, { foreignKey: 'modeloId', as: 'fotos' });
Modelo.hasMany(ModeloOpcion, { foreignKey: 'modeloId', as: 'opciones' });
Variante.belongsTo(Modelo, { foreignKey: 'modeloId', as: 'modelo' });

Venta.hasMany(VentaItem, { foreignKey: 'ventaId', as: 'items' });
MovimientoStock.belongsTo(Usuario, { foreignKey: 'usuarioId', as: 'usuario' });
MovimientoStock.belongsTo(Variante, { foreignKey: 'varianteId', as: 'variante' });

module.exports = {
  sequelize,
  Comercio,
  ComercioFuncionalidad,
  Rol,
  Usuario,
  TipoProducto,
  Caracteristica,
  OpcionCaracteristica,
  TipoCaracteristica,
  ValorAtributo,
  Modelo,
  ModeloOpcion,
  Foto,
  Variante,
  Venta,
  VentaItem,
  MovimientoStock,
};
