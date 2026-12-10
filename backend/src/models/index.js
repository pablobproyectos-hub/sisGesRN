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
  zonaHoraria: { type: DataTypes.STRING, defaultValue: 'America/Argentina/Buenos_Aires' },
  whatsapp: DataTypes.STRING,
  instagram: DataTypes.STRING,
  direccion: DataTypes.STRING,
  horario: DataTypes.STRING,
  presentacion: DataTypes.TEXT,
  plazoCuentaDias: { type: DataTypes.INTEGER, defaultValue: 30 },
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
  usuario: DataTypes.STRING,
  passwordHash: DataTypes.STRING,
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
  ultimoLogin: DataTypes.DATE,
});

const TipoProducto = definir('TipoProducto', 'tipos_producto', {
  comercioId: DataTypes.UUID,
  nombre: DataTypes.STRING,
  orden: { type: DataTypes.INTEGER, defaultValue: 0 },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
  tallesIds: { type: DataTypes.JSONB, defaultValue: [] },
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
  precioOferta: DataTypes.DECIMAL(12, 2),
  genero: { type: DataTypes.STRING, defaultValue: 'mujer' },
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
  colorId: DataTypes.INTEGER,
  tipo: { type: DataTypes.STRING, defaultValue: 'foto' },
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
  subtotal: DataTypes.DECIMAL(12, 2),
  descuento: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  recargo: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  total: DataTypes.DECIMAL(12, 2),
  nota: DataTypes.STRING,
  cajaId: DataTypes.INTEGER,
  clienteId: DataTypes.INTEGER,
  anuladaEn: DataTypes.DATE,
  anuladaPorId: DataTypes.INTEGER,
  motivoAnulacion: DataTypes.STRING,
});

const VentaItem = definir('VentaItem', 'venta_items', {
  ventaId: DataTypes.INTEGER,
  varianteId: DataTypes.INTEGER,
  descripcion: DataTypes.STRING,
  codigo: DataTypes.STRING,
  cantidad: DataTypes.INTEGER,
  precioUnitario: DataTypes.DECIMAL(12, 2),
  subtotal: DataTypes.DECIMAL(12, 2),
  ventaItemOrigenId: DataTypes.INTEGER,
});

const VentaPago = definir('VentaPago', 'venta_pagos', {
  ventaId: DataTypes.INTEGER,
  medioPagoId: DataTypes.INTEGER,
  monto: DataTypes.DECIMAL(12, 2),
  cuentaDestinoId: DataTypes.INTEGER,
  tarjeta: DataTypes.STRING,
  cuotas: DataTypes.INTEGER,
});

const MedioPago = definir('MedioPago', 'medios_pago', {
  comercioId: DataTypes.UUID,
  nombre: DataTypes.STRING,
  esEfectivo: { type: DataTypes.BOOLEAN, defaultValue: false },
  pideCuenta: { type: DataTypes.BOOLEAN, defaultValue: false },
  esCuentaCorriente: { type: DataTypes.BOOLEAN, defaultValue: false },
  planes: { type: DataTypes.JSONB, defaultValue: [] },
  orden: { type: DataTypes.INTEGER, defaultValue: 0 },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const CuentaDestino = definir('CuentaDestino', 'cuentas_destino', {
  comercioId: DataTypes.UUID,
  nombre: DataTypes.STRING,
  detalle: DataTypes.STRING,
  orden: { type: DataTypes.INTEGER, defaultValue: 0 },
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
  enTienda: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const Cliente = definir('Cliente', 'clientes', {
  comercioId: DataTypes.UUID,
  nombre: DataTypes.STRING,
  telefono: DataTypes.STRING,
  dni: DataTypes.STRING,
  notas: DataTypes.STRING,
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const MovimientoCliente = definir('MovimientoCliente', 'movimientos_cliente', {
  comercioId: DataTypes.UUID,
  clienteId: DataTypes.INTEGER,
  tipo: DataTypes.STRING,
  monto: DataTypes.DECIMAL(12, 2),
  concepto: DataTypes.STRING,
  fecha: { type: DataTypes.DATE, defaultValue: DataTypes.NOW },
  ventaId: DataTypes.INTEGER,
  movimientoDineroId: DataTypes.INTEGER,
  usuarioId: DataTypes.INTEGER,
  prenda: DataTypes.STRING,
  descripcion: DataTypes.STRING,
  color: DataTypes.STRING,
  formaPago: DataTypes.STRING,
  importe: DataTypes.DECIMAL(12, 2),
  pagoMomento: DataTypes.DECIMAL(12, 2),
});

const Caja = definir('Caja', 'cajas', {
  comercioId: DataTypes.UUID,
  abiertaPorId: DataTypes.INTEGER,
  abiertaEn: DataTypes.DATE,
  montoInicial: DataTypes.DECIMAL(12, 2),
  cerradaPorId: DataTypes.INTEGER,
  cerradaEn: DataTypes.DATE,
  esperado: DataTypes.DECIMAL(12, 2),
  contado: DataTypes.DECIMAL(12, 2),
  diferencia: DataTypes.DECIMAL(12, 2),
  resumen: DataTypes.JSONB,
  notas: DataTypes.STRING,
  retirado: DataTypes.DECIMAL(12, 2),
  queda: DataTypes.DECIMAL(12, 2),
  automatica: { type: DataTypes.BOOLEAN, defaultValue: false },
});

const MovimientoDinero = definir('MovimientoDinero', 'movimientos_dinero', {
  comercioId: DataTypes.UUID,
  tipo: DataTypes.STRING,
  concepto: DataTypes.STRING,
  monto: DataTypes.DECIMAL(12, 2),
  medioPagoId: DataTypes.INTEGER,
  cajaId: DataTypes.INTEGER,
  usuarioId: DataTypes.INTEGER,
  compraId: DataTypes.INTEGER,
  ventaId: DataTypes.INTEGER,
  cuentaDestinoId: DataTypes.INTEGER,
});

const Proveedor = definir('Proveedor', 'proveedores', {
  comercioId: DataTypes.UUID,
  nombre: DataTypes.STRING,
  telefono: DataTypes.STRING,
  notas: DataTypes.STRING,
  activo: { type: DataTypes.BOOLEAN, defaultValue: true },
});

const Compra = definir('Compra', 'compras', {
  comercioId: DataTypes.UUID,
  proveedorId: DataTypes.INTEGER,
  usuarioId: DataTypes.INTEGER,
  total: DataTypes.DECIMAL(12, 2),
  nota: DataTypes.STRING,
});

const CompraItem = definir('CompraItem', 'compra_items', {
  compraId: DataTypes.INTEGER,
  varianteId: DataTypes.INTEGER,
  cantidad: DataTypes.INTEGER,
  costoUnitario: DataTypes.DECIMAL(12, 2),
  subtotal: DataTypes.DECIMAL(12, 2),
});

const HistorialPrecio = definir('HistorialPrecio', 'historial_precios', {
  comercioId: DataTypes.UUID,
  modeloId: DataTypes.INTEGER,
  anterior: DataTypes.DECIMAL(12, 2),
  nuevo: DataTypes.DECIMAL(12, 2),
  usuarioId: DataTypes.INTEGER,
  motivo: DataTypes.STRING,
});

const Cierre = definir('Cierre', 'cierres', {
  comercioId: DataTypes.UUID,
  tipo: DataTypes.STRING,
  desde: DataTypes.DATEONLY,
  hasta: DataTypes.DATEONLY,
  datos: DataTypes.JSONB,
  usuarioId: DataTypes.INTEGER,
});

const MovimientoStock = definir('MovimientoStock', 'movimientos_stock', {
  comercioId: DataTypes.UUID,
  varianteId: DataTypes.INTEGER,
  tipo: DataTypes.STRING,
  cantidad: DataTypes.INTEGER,
  stockResultante: DataTypes.INTEGER,
  usuarioId: DataTypes.INTEGER,
  ventaId: DataTypes.INTEGER,
  compraId: DataTypes.INTEGER,
  pedidoId: DataTypes.INTEGER,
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
Venta.hasMany(VentaPago, { foreignKey: 'ventaId', as: 'pagos' });
VentaItem.belongsTo(Venta, { foreignKey: 'ventaId', as: 'venta' });
VentaPago.belongsTo(Venta, { foreignKey: 'ventaId', as: 'venta' });
MovimientoDinero.belongsTo(MedioPago, { foreignKey: 'medioPagoId', as: 'medio' });
MovimientoDinero.belongsTo(Usuario, { foreignKey: 'usuarioId', as: 'usuario' });
Compra.belongsTo(Usuario, { foreignKey: 'usuarioId', as: 'usuario' });
CompraItem.belongsTo(Variante, { foreignKey: 'varianteId', as: 'variante' });
Caja.belongsTo(Usuario, { foreignKey: 'abiertaPorId', as: 'abiertaPor' });
Caja.belongsTo(Usuario, { foreignKey: 'cerradaPorId', as: 'cerradaPor' });
Compra.hasMany(CompraItem, { foreignKey: 'compraId', as: 'items' });
Compra.belongsTo(Proveedor, { foreignKey: 'proveedorId', as: 'proveedor' });
MovimientoStock.belongsTo(Usuario, { foreignKey: 'usuarioId', as: 'usuario' });
MovimientoStock.belongsTo(Variante, { foreignKey: 'varianteId', as: 'variante' });
MovimientoCliente.belongsTo(Usuario, { foreignKey: 'usuarioId', as: 'usuario' });
MovimientoCliente.belongsTo(Cliente, { foreignKey: 'clienteId', as: 'cliente' });

const Pedido = definir('Pedido', 'pedidos', {
  comercioId: DataTypes.UUID,
  numero: DataTypes.INTEGER,
  token: DataTypes.STRING,
  estado: { type: DataTypes.STRING, defaultValue: 'pendiente' },
  clienteNombre: DataTypes.STRING,
  clienteTelefono: DataTypes.STRING,
  clienteDni: DataTypes.STRING,
  clienteEmail: DataTypes.STRING,
  nota: DataTypes.STRING,
  subtotal: DataTypes.DECIMAL(12, 2),
  recargo: { type: DataTypes.DECIMAL(12, 2), defaultValue: 0 },
  total: DataTypes.DECIMAL(12, 2),
  medioPago: { type: DataTypes.STRING, defaultValue: 'manual' },
  pagoReferencia: DataTypes.STRING,
  pagoUrl: DataTypes.STRING,
  aliasPago: DataTypes.STRING,
  cuentaDestinoId: DataTypes.INTEGER,
  pagadoEn: DataTypes.DATE,
  venceEn: DataTypes.DATE,
  ventaId: DataTypes.INTEGER,
});
const PedidoItem = definir('PedidoItem', 'pedido_items', {
  pedidoId: DataTypes.INTEGER,
  varianteId: DataTypes.INTEGER,
  codigo: DataTypes.STRING,
  descripcion: DataTypes.STRING,
  talle: DataTypes.STRING,
  color: DataTypes.STRING,
  foto: DataTypes.STRING,
  cantidad: DataTypes.INTEGER,
  precioUnitario: DataTypes.DECIMAL(12, 2),
  subtotal: DataTypes.DECIMAL(12, 2),
});
Pedido.hasMany(PedidoItem, { foreignKey: 'pedidoId', as: 'items' });
PedidoItem.belongsTo(Pedido, { foreignKey: 'pedidoId', as: 'pedido' });

module.exports = {
  sequelize,
  Pedido,
  PedidoItem,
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
  VentaPago,
  MedioPago,
  CuentaDestino,
  Cliente,
  MovimientoCliente,
  Caja,
  MovimientoDinero,
  Proveedor,
  Compra,
  CompraItem,
  HistorialPrecio,
  Cierre,
};
