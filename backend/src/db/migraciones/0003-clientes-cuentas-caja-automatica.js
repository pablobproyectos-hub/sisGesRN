const { DataTypes } = require('sequelize');

/**
 * Tercera etapa:
 *  - Cuentas donde llegan las transferencias (se eligen al cobrar).
 *  - Clientes con cuenta corriente (fiado): compras a cuenta, pagos y ajustes.
 *  - Caja automática: se abre sola con lo que quedó del cierre anterior, y al
 *    cerrar contar el efectivo es opcional (se puede anotar cuánto se retira).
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

async function up({ context: qi }) {
  // --- Cuentas donde llegan las transferencias -------------------------------------------
  await qi.createTable('cuentas_destino', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    nombre: { type: DataTypes.STRING(60), allowNull: false },
    // Alias, CBU o titular: para reconocerla.
    detalle: { type: DataTypes.STRING(120), allowNull: true },
    orden: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });

  // Formas de pago: si al cobrar se pregunta a qué cuenta llegó, y cuál es la cuenta corriente.
  await qi.addColumn('medios_pago', 'pideCuenta', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
  await qi.addColumn('medios_pago', 'esCuentaCorriente', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
  await qi.sequelize.query(`UPDATE medios_pago SET "pideCuenta" = true WHERE lower(nombre) LIKE 'transferencia%'`);
  // Si el comercio ya había creado una "cuenta corriente" a mano, se usa esa (una por comercio).
  await qi.sequelize.query(`
    UPDATE medios_pago SET "esCuentaCorriente" = true, "esEfectivo" = false, "pideCuenta" = false, nombre = 'Cuenta corriente'
    WHERE id IN (SELECT MIN(id) FROM medios_pago WHERE lower(trim(nombre)) IN ('cuenta corriente', 'cta cte', 'cta. cte.', 'fiado') GROUP BY "comercioId")`);
  await qi.sequelize.query(`
    INSERT INTO medios_pago ("comercioId", nombre, "esEfectivo", "esCuentaCorriente", orden, activo, "createdAt", "updatedAt")
    SELECT c.id, 'Cuenta corriente', false, true, COALESCE(MAX(m.orden), 0) + 1, true, NOW(), NOW()
    FROM comercios c LEFT JOIN medios_pago m ON m."comercioId" = c.id
    WHERE NOT EXISTS (SELECT 1 FROM medios_pago x WHERE x."comercioId" = c.id AND x."esCuentaCorriente")
    GROUP BY c.id`);
  await qi.addColumn('venta_pagos', 'cuentaDestinoId', ref('cuentas_destino', { nulo: true, onDelete: 'SET NULL' }));
  await qi.addColumn('movimientos_dinero', 'cuentaDestinoId', ref('cuentas_destino', { nulo: true, onDelete: 'SET NULL' }));

  // --- Clientes y cuenta corriente ----------------------------------------------------------
  await qi.createTable('clientes', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    nombre: { type: DataTypes.STRING(100), allowNull: false },
    telefono: { type: DataTypes.STRING(40), allowNull: true },
    dni: { type: DataTypes.STRING(20), allowNull: true },
    notas: { type: DataTypes.STRING(300), allowNull: true },
    activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    ...fechas(),
  });
  await qi.addIndex('clientes', ['comercioId', 'nombre']);
  await qi.addColumn('ventas', 'clienteId', ref('clientes', { nulo: true, onDelete: 'SET NULL' }));

  await qi.createTable('movimientos_cliente', {
    id: id(),
    comercioId: ref('comercios', { onDelete: 'CASCADE' }),
    clienteId: ref('clientes', { onDelete: 'CASCADE' }),
    // 'compra' (fiado) | 'pago' | 'ajuste' | 'devolucion' | 'anulacion'
    tipo: { type: DataTypes.STRING(12), allowNull: false },
    // Positivo = la deuda sube · negativo = baja.
    monto: plata(),
    concepto: { type: DataTypes.STRING(160), allowNull: true },
    // Fecha del movimiento (puede ser anterior, al pasar datos viejos).
    fecha: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    ventaId: ref('ventas', { nulo: true, onDelete: 'SET NULL' }),
    movimientoDineroId: ref('movimientos_dinero', { nulo: true, onDelete: 'SET NULL' }),
    usuarioId: ref('usuarios', { nulo: true, onDelete: 'SET NULL' }),
    ...fechas(),
  });
  await qi.addIndex('movimientos_cliente', ['clienteId', 'fecha']);
  await qi.addIndex('movimientos_cliente', ['comercioId', 'fecha']);

  // --- Caja automática -------------------------------------------------------------------------
  // Efectivo que se retiró al cerrar y el que quedó para el día siguiente.
  await qi.addColumn('cajas', 'retirado', plata(true));
  await qi.addColumn('cajas', 'queda', plata(true));
  await qi.addColumn('cajas', 'automatica', { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
  await qi.sequelize.query('UPDATE cajas SET queda = contado WHERE "cerradaEn" IS NOT NULL');
}

async function down({ context: qi }) {
  for (const c of ['retirado', 'queda', 'automatica']) await qi.removeColumn('cajas', c);
  await qi.dropTable('movimientos_cliente');
  await qi.removeColumn('ventas', 'clienteId');
  await qi.dropTable('clientes');
  await qi.removeColumn('movimientos_dinero', 'cuentaDestinoId');
  await qi.removeColumn('venta_pagos', 'cuentaDestinoId');
  await qi.sequelize.query('DELETE FROM medios_pago WHERE "esCuentaCorriente" = true');
  await qi.removeColumn('medios_pago', 'esCuentaCorriente');
  await qi.removeColumn('medios_pago', 'pideCuenta');
  await qi.dropTable('cuentas_destino');
}

module.exports = { up, down };
