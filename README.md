# sisGesRN — Gestión de comercios

Sistema para administrar un comercio (productos, stock, precios, fotos, ventas)
pensado para usarse desde el celular. Es **multi-comercio** (cada negocio ve
solo sus datos) y **multi-rubro** (nada está atado a "ropa": talle y color son
los nombres que este comercio le da a sus dos atributos de variante).

La **venta online** es un módulo aparte que se activa por comercio
(`tienda_online` en `backend/src/config/funcionalidades.js`). Todavía no está
construida: la administración funciona completa sin ella.

```
backend/    API REST (Node + Express + Sequelize + PostgreSQL, migraciones con Umzug)
frontend/   App web instalable (React + Vite), pensada primero para celular
```

## Estado: demo

- Cargar un producto con foto, tipo, precio y cantidades en grilla talle × color;
  características, ubicación y costo opcionales (se pueden completar después).
- Código por variante (`0147-MN`), búsqueda tolerante (`147mn`, `147 MN`…).
- Hoja A4 de etiquetas con QR (con o sin precio) para imprimir en impresora común.
- Búsqueda con filtros combinables y cantidad de resultados por opción.
- Ficha con stock por talle × color, ajuste de stock, historial de movimientos,
  duplicar modelo, cargar mercadería.
- Vender: por código, QR o desde la ficha; descuenta stock.
- Configuración de tipos, características, talles y colores.

Fuera de la demo: caja, descuentos, informes y cierres, gestión de usuarios y
permisos (el modelo de datos y los controles ya están), panel `/admin`,
tienda pública y compra online, fotos en almacenamiento externo.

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
```

## Cómo está armado

- **Separación por comercio**: toda tabla de un comercio lleva `comercioId`.
  Las consultas pasan por `conComercio()` (`utils/scopeComercio.js`), que falla
  si falta el comercio. El comercio sale siempre del token, nunca del navegador.
- **Permisos**: cada usuario tiene un rol; el rol "Administrador" (`esAdmin`)
  tiene todo. Las rutas usan `exigirPermiso('...')` con las claves de
  `config/permisos.js` (ver costos, cambiar precios, ajustar stock, vender…).
  Un rol también guarda su tope de descuento para cuando existan descuentos.
- **Productos**: un *modelo* (diseño, con número correlativo por comercio,
  precio, características y fotos) tiene una o más *variantes* (talle + color,
  con su código y stock). Los productos no se borran: se ocultan.
- **Stock**: es un historial de movimientos (carga, venta, devolución, ajuste)
  con el usuario que lo hizo. `variantes.stock` es una copia del saldo que se
  actualiza en la misma transacción, con la fila bloqueada.
- **Fotos**: se achican en el celular antes de subir. Hoy se guardan en disco
  (`backend/data/fotos`); el acceso está concentrado en
  `services/almacenamiento.js` para pasar a un servicio externo en producción.
