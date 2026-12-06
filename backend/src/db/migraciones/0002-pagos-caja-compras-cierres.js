const { DataTypes } = require('sequelize');

/**
 * Segunda etapa: formas de pago, descuentos, cambios y anulaciones,
 * caja y movimientos de dinero, proveedores y compras, historial de
 * precios, cierres semanales/mensuales y datos públicos del comercio
 * (para la tienda online).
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
const plata = (nulo = false) => ({ type: DataTypes.DECIMAL(12, 2), allowNull: nulo });

const MEDIOS_INICIALES = [
  ['Efectivo', true],
  ['Transferencia', false],
  ['Débito', false],
  ['Crédito', false],
  ['Mercado Pago', false],
];

async function up({ context: qi }) {
  // --- Datos del comercio (se muestran en la tienda online) ----------------------
  await qi.addColumn('comercios', 'zonaHoraria', { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'America/Argentina/Buenos_Aires' });
  await qi.addColumn('comercios', 'whatsapp', { type: DataTypes.STRING(30), allowNull: true });
  await qi.addColumn('comercios', 'instagram', { type: DataTypes.STRING(60), allowNull: true });
  await qi.addColumn('comercios', 'direccion', { type: DataTypes.STRING(160), allowNull: true });
  await qi.addColumn('comercios', 'horario', { type: DataTypes.STRING(160), allowNull: true });
  await qi.addColumn('comercios', 'presentacion', { type: DataTypes.TEXT, allowNull: true });

  // --- Formas de pago ---------------------------------------------------------------
  await qi.createTable('medios_pago', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    nombre: { type: DataTypes.STRING(40), allowNull: false },
    // El efectivo es el que se cuenta al cerrar la caja.
    esEfectivo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    orden: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });
  const [comercios] = await qi.sequelize.query('SELECT id FROM comercios');
  for (const c of comercios) {
    for (const [i, [nombre, esEfectivo]] of MEDIOS_INICIALES.entries()) {
      await qi.bulkInsert('medios_pago', [{ comercioId: c.id, nombre, esEfectivo, orden: i, activo: true, createdAt: new Date(), updatedAt: new Date() }]);
    }
  }

  // --- Caja -------------------------------------------------------------------------------
  await qi.createTable('cajas', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    abiertaPorId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    abiertaEn: { type: DataTypes.DATE, allowNull: false },
    montoInicial: plata(),
    cerradaPorId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    cerradaEn: { type: DataTypes.DATE, allowNull: true },
    // Efectivo que debería haber, el que se contó y la diferencia.
    esperado: plata(true),
    contado: plata(true),
    diferencia: plata(true),
    // Resumen por forma de pago al cerrar.
    resumen: { type: DataTypes.JSONB, allowNull: true },
    notas: { type: DataTypes.STRING(300), allowNull: true },
    ...fechas(),
  });
  await qi.addIndex('cajas', ['comercioId', 'abiertaEn']);
  // Una sola caja abierta por comercio.
  await qi.sequelize.query('CREATE UNIQUE INDEX cajas_una_abierta ON cajas ("comercioId") WHERE "cerradaEn" IS NULL');

  // --- Ventas: descuento, anulación, cambios ----------------------------------------------
  await qi.addColumn('ventas', 'subtotal', { type: DataTypes.DECIMAL(12, 2), allowNull: true });
  await qi.addColumn('ventas', 'descuento', { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 });
  await qi.addColumn('ventas', 'nota', { type: DataTypes.STRING(300), allowNull: true });
  await qi.addColumn('ventas', 'cajaId', ref('cajas', { nulo: true, onDelete: 'SET NULL' }));
  await qi.addColumn('ventas', 'anuladaEn', { type: DataTypes.DATE, allowNull: true });
  await qi.addColumn('ventas', 'anuladaPorId', ref('usuarios', { nulo: true, onDelete: 'SET NULL' }));
  await qi.addColumn('ventas', 'motivoAnulacion', { type: DataTypes.STRING(200), allowNull: true });
  await qi.sequelize.query('UPDATE ventas SET subtotal = total WHERE subtotal IS NULL');
  // Cantidad negativa = prenda que vuelve (cambio o devolución). Si viene de una venta anterior, se guarda cuál.
  await qi.addColumn('venta_items', 'ventaItemOrigenId', ref('venta_items', { nulo: true, onDelete: 'SET NULL' }));

  await qi.createTable('venta_pagos', {
    id: id(),
    ventaId: ref('ventas', { onDelete: 'CASCADE' }),
    medioPagoId: ref('medios_pago'),
    // Negativo = se le devolvió plata al cliente.
    monto: plata(),
    ...fechas(),
  });
  await qi.addIndex('venta_pagos', ['ventaId']);

  // --- Proveedores y compras ------------------------------------------------------------
  await qi.createTable('proveedores', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    nombre: { type: DataTypes.STRING(100), allowNull: false },
    telefono: { type: DataTypes.STRING(40), allowNull: true },
    notas: { type: DataTypes.STRING(300), allowNull: true },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });
  await qi.createTable('compras', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    proveedorId: ref('proveedores', { nulo: true, onDelete: 'SET NULL' }),
    usuarioId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    total: plata(),
    nota: { type: DataTypes.STRING(300), allowNull: true },
    ...fechas(),
  });
  await qi.addIndex('compras', ['comercioId', 'createdAt']);
  await qi.createTable('compra_items', {
    id: id(),
    compraId: ref('compras', { onDelete: 'CASCADE' }),
    varianteId: ref('variantes'),
    cantidad: { type: DataTypes.INTEGER, allowNull: false },
    costoUnitario: plata(),
    subtotal: plata(),
    ...fechas(),
  });
  await qi.addColumn('movimientos_stock', 'compraId', ref('compras', { nulo: true, onDelete: 'SET NULL' }));

  // --- Entradas y salidas de dinero que no son ventas (gastos, retiros, pago a proveedores) -----
  await qi.createTable('movimientos_dinero', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    tipo: { type: DataTypes.STRING(10), allowNull: false }, // 'ingreso' | 'egreso'
    concepto: { type: DataTypes.STRING(160), allowNull: false },
    monto: plata(),
    medioPagoId: ref('medios_pago'),
    cajaId: ref('cajas', { nulo: true, onDelete: 'SET NULL' }),
    usuarioId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    compraId: ref('compras', { nulo: true, onDelete: 'SET NULL' }),
    ventaId: ref('ventas', { nulo: true, onDelete: 'SET NULL' }),
    ...fechas(),
  });
  await qi.addIndex('movimientos_dinero', ['comercioId', 'createdAt']);

  // --- Historial de precios ---------------------------------------------------------------
  await qi.createTable('historial_precios', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    modeloId: ref('modelos', { onDelete: 'CASCADE' }),
    anterior: plata(),
    nuevo: plata(),
    usuarioId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    motivo: { type: DataTypes.STRING(160), allowNull: true },
    ...fechas(),
  });
  await qi.addIndex('historial_precios', ['modeloId']);

  // --- Cierres semanales y mensuales (foto guardada del período) ------------------------------
  await qi.createTable('cierres', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    tipo: { type: DataTypes.STRING(10), allowNull: false }, // 'semanal' | 'mensual'
    desde: { type: DataTypes.DATEONLY, allowNull: false },
    hasta: { type: DataTypes.DATEONLY, allowNull: false },
    datos: { type: DataTypes.JSONB, allowNull: false },
    usuarioId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    ...fechas(),
  });
  await qi.addIndex('cierres', ['comercioId', 'tipo', 'desde'], { unique: true });
}

async function down({ context: qi }) {
  for (const t of ['cierres', 'historial_precios', 'movimientos_dinero']) await qi.dropTable(t);
  await qi.removeColumn('movimientos_stock', 'compraId');
  for (const t of ['compra_items', 'compras', 'proveedores', 'venta_pagos']) await qi.dropTable(t);
  await qi.removeColumn('venta_items', 'ventaItemOrigenId');
  for (const c of ['subtotal', 'descuento', 'nota', 'cajaId', 'anuladaEn', 'anuladaPorId', 'motivoAnulacion']) await qi.removeColumn('ventas', c);
  await qi.dropTable('cajas');
  await qi.dropTable('medios_pago');
  for (const c of ['zonaHoraria', 'whatsapp', 'instagram', 'direccion', 'horario', 'presentacion']) await qi.removeColumn('comercios', c);
}

module.exports = { up, down, MEDIOS_INICIALES };
