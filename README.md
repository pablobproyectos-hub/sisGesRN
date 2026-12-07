# sisGesRN — Gestión de comercios

Sistema para administrar un comercio (productos, stock, precios, fotos, ventas)
pensado para usarse desde el celular. Es **multi-comercio** (cada negocio ve
solo sus datos) y **multi-rubro** (nada está atado a "ropa": talle y color son
los nombres que este comercio le da a sus dos atributos de variante).

La **tienda online** es un módulo aparte que se activa por comercio
(`tienda_online` en `backend/src/config/funcionalidades.js`). Hoy es un catálogo
público con consulta por WhatsApp; la compra online todavía no está. La
administración funciona completa sin ella.

```
backend/    API REST (Node + Express + Sequelize + PostgreSQL, migraciones con Umzug)
frontend/   App web instalable (React + Vite), pensada primero para celular
```

## Estado: demo

- Cargar un producto con foto, tipo, precio y cantidades en grilla talle × color;
  características, ubicación y costo opcionales (se pueden completar después).
- Código por variante (`0147-MN`), búsqueda tolerante (`147mn`, `147 MN`…).
- Etiquetas A4 con QR en 3 tamaños, contenido a elegir, empezar en una etiqueta
  ya usada de la hoja, y carga rápida (últimos cargados / todo lo que tiene stock).
  El QR abre la ficha (con sesión) o el producto en la tienda (sin sesión).
- Búsqueda con filtros combinables y cantidad de resultados por opción.
- Ficha con stock por talle × color, ajuste de stock, historial de movimientos y
  de precios, duplicar modelo, cargar mercadería.
- Cambio de precios en masa (porcentaje, monto o precio fijo, con redondeo y vista previa).
- Vender: por código, QR, nombre o desde la ficha. Descuento con tope por rol,
  pago dividido en varios medios, vuelto, cambios y devoluciones, anular venta.
- Caja: apertura, ingresos y egresos, cierre con diferencia contra lo esperado.
- Compras a proveedores: suman stock con su costo, deuda y pagos.
- Estadísticas (ventas, ganancia, medios de pago, horarios, más vendidos,
  stock para reponer y sin movimiento) y cierres semanales y mensuales.
- Datos del local y medios de pago; tienda pública en `/t/<slug>`.
- Panel `/admin` del dueño del sistema: alta de comercios, activar módulos.
- Configuración de tipos, características, talles y colores.

- Usuarios y permisos (Más → Usuarios y permisos): alta de personas con email y
  contraseña, roles con permisos a elección y tope de descuento, baja que corta la
  sesión al instante. Siempre queda al menos un administrador activo.

Pendiente: compra online, factura electrónica (ARCA), fiado/señas.

## Cómo correrlo

Requisitos: Node 20+ y PostgreSQL.

1. Crear un usuario de base propio (no usar el de otros sistemas):
   ```sql
   CREATE ROLE sisges LOGIN CREATEDB PASSWORD 'una-contraseña';
   ```
   y las bases `sisges` y `sisges_test` (`createdb -U sisges -h localhost sisges`).
2. `cp backend/.env.example backend/.env` y completar `DB_PASSWORD`.
3. Instalar y cargar datos de ejemplo:
   ```bash
   cd backend && npm install && npm run demo
   cd ../frontend && npm install
   ```
4. Arrancar (dos terminales):
   ```bash
   cd backend && npm run dev      # API en http://localhost:3000
   cd frontend && npm run dev     # App en http://localhost:5173
   ```
5. Entrar a `http://localhost:5173/c/local-demo`. El usuario y la contraseña de
   la demo están en `backend/src/scripts/cargarDemo.js`.

**Desde el celular** (mismo wifi): abrir `http://<IP-de-la-PC>:5173/c/local-demo`.
La cámara para escanear QR dentro de la app necesita HTTPS; mientras tanto, la
cámara común del celular abre el QR de la etiqueta y lleva a la ficha.

`npm run demo` borra y recrea **solo** el comercio `local-demo`.

### Otros comandos (backend)

```bash
npm test                    # tests (usan la base sisges_test, que se vacía)
npm run migracion:estado    # migraciones aplicadas / pendientes
npm run crear-comercio -- "Nombre" slug email "contraseña" Talle Color
npm run build:frontend      # compila el frontend dentro de backend/public
npm run admin:hash -- "contraseña larga"   # hash para ADMIN_PASSWORD_HASH
```

**Panel `/admin`**: solo existe si están `ADMIN_EMAIL` y `ADMIN_PASSWORD_HASH`
en el `.env` (ver `.env.example`). Sin ellas responde 404.

**Fotos en la nube**: con `ALMACENAMIENTO=s3` y las variables `S3_*` las fotos
van a Cloudflare R2, AWS S3 o cualquier servicio compatible; si no, quedan en disco.

## Cómo está armado

- **Separación por comercio**: toda tabla de un comercio lleva `comercioId`.
  Las consultas pasan por `conComercio()` (`utils/scopeComercio.js`), que falla
  si falta el comercio. El comercio sale siempre del token, nunca del navegador.
- **Permisos**: cada usuario tiene un rol; el rol "Administrador" (`esAdmin`)
  tiene todo. Las rutas usan `exigirPermiso('...')` con las claves de
  `config/permisos.js` (ver costos, cambiar precios, ajustar stock, vender…).
  Un rol también guarda su tope de descuento (en %).
- **Productos**: un *modelo* (diseño, con número correlativo por comercio,
  precio, características y fotos) tiene una o más *variantes* (talle + color,
  con su código y stock). Los productos no se borran: se ocultan.
- **Stock**: es un historial de movimientos (carga, compra, venta, devolución,
  ajuste, anulación) con el usuario que lo hizo. `variantes.stock` es una copia del saldo que se
  actualiza en la misma transacción, con la fila bloqueada.
- **Dinero**: cada venta guarda sus pagos por medio y queda en la caja abierta.
  Ingresos, egresos y pagos a proveedores son `movimientos_dinero`. Anular una
  venta devuelve el stock y deja el movimiento contrario (no se borra nada).
- **Fotos**: se achican en el celular antes de subir. Se guardan en disco
  (`backend/data/fotos`) o en S3/R2; todo pasa por `services/almacenamiento.js`.
