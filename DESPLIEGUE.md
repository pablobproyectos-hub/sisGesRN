# Despliegue de Rosa Negra (primera salida para mostrar)

Plan inicial **sin costo**: app en Render (gratis) + base en Neon (gratis) + fotos en Cloudflare R2.
Después se pasa la app a un plan pago sin perder datos ni cambiar la dirección.

## 0. Antes de empezar
- El código tiene que estar en GitHub (repo privado).
- `backend/public` NO está en git: el hosting tiene que compilar el frontend (ver paso 3).
- El panel `/admin` ya no existe en este repo: el comercio se crea con un comando (paso 4) y la tienda online viene encendida de fábrica.

## 1. Fotos: Cloudflare R2
1. Crear cuenta en cloudflare.com (gratis). Para activar R2 pide cargar una tarjeta, pero el plan gratis incluye 10 GB y no se cobra mientras no se pase.
2. Menú **R2 Object Storage** → **Create bucket** → nombre `rosanegra-fotos`.
3. Dentro del bucket → **Settings** → **Public access** → activar el dominio `r2.dev`. Copiar la URL pública (`https://pub-xxxx.r2.dev`). Esa es `FOTOS_URL_PUBLICA`.
4. En R2 (pantalla principal) → **Manage API Tokens** → **Create API token** → permiso **Object Read & Write**, limitado al bucket `rosanegra-fotos`. Guardar **Access Key ID** y **Secret Access Key** (el secreto se muestra una sola vez).
5. Anotar el **Account ID** (aparece en la misma pantalla de R2). El endpoint es `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.

## 2. Base de datos: Neon
1. Crear cuenta en neon.tech (gratis) → **New project** (región más cercana, ej. São Paulo si aparece).
2. En **Connection details** copiar: host, base de datos, usuario y contraseña (el sistema los usa por separado, no como una sola URL).

## 3. App: Render
1. render.com → **New** → **Web Service** → conectar el repo de GitHub.
2. Configuración:
   - **Root Directory:** vacío (raíz del repo)
   - **Build Command:**
     `cd frontend && npm ci && npm run build && cd ../backend && npm ci --omit=dev`
   - **Start Command:** `cd backend && npm start`
   - **Plan:** Free
   - **Health Check Path:** `/api/health`
3. Variables de entorno (**Environment**):

| Variable | Valor |
|---|---|
| `NODE_ENV` | `production` |
| `DB_HOST` | host de Neon |
| `DB_NAME` | base de Neon |
| `DB_USER` | usuario de Neon |
| `DB_PASSWORD` | contraseña de Neon |
| `JWT_SECRET` | texto aleatorio de 32+ caracteres (ver abajo) |
| `ALMACENAMIENTO` | `s3` |
| `S3_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `S3_REGION` | `auto` |
| `S3_BUCKET` | `rosanegra-fotos` |
| `S3_ACCESS_KEY_ID` | de R2 |
| `S3_SECRET_ACCESS_KEY` | de R2 |
| `FOTOS_URL_PUBLICA` | `https://pub-xxxx.r2.dev` |
| `CORS_ORIGIN` | la URL de Render (ej. `https://rosanegra.onrender.com`) |

Generar el `JWT_SECRET` en PowerShell:
```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }) -as [byte[]])
```

4. **Create Web Service**. Al arrancar corre solo las migraciones y crea las tablas.
5. Comprobar `https://<tu-app>.onrender.com/api/health` → `{"estado":"ok"}`.

## 4. Crear el comercio (una sola vez)
Render gratis no da consola. Se hace **desde tu PC apuntando a la base de Neon**:

```powershell
cd C:\Users\pbris\Desktop\sisGesRN\backend
$env:NODE_ENV="production"
$env:DB_HOST="<host de Neon>"
$env:DB_NAME="<base>"
$env:DB_USER="<usuario>"
$env:DB_PASSWORD="<contraseña>"
npm run crear-comercio -- "Rosa Negra" rosa-negra email@dueña.com "contraseña-larga" Talle Color
```
Cerrar la ventana de PowerShell después, para que las variables no queden.

Entrar a `https://<tu-app>.onrender.com/panel` (el panel) y a `https://<tu-app>.onrender.com/` (la tienda).

**El slug tiene que ser `rosa-negra`**: el frontend lo trae fijo (`frontend/src/lib/ruta.js`). Si usás otro, definí `VITE_COMERCIO_SLUG` en Render antes de compilar.

Si ella pierde la contraseña y no hay otro administrador que se la cambie desde el panel (Usuarios), se resetea desde tu PC con las mismas variables del paso 4:
```powershell
npm run resetear-clave -- email@dueña.com "nueva-contraseña-larga"
```

## 5. Direcciones
- `/` → la tienda (lo que ven los clientes)
- `/panel` → el panel de gestión (login)
- Los links viejos (`/c/<slug>/...` y `/t/<slug>/...`), por ejemplo los QR de etiquetas ya impresas, redirigen solos a las nuevas.

## 6. Dominio .com.ar (más adelante)
1. Comprar en nic.ar (o un revendedor).
2. En Render → **Settings → Custom Domains** → agregar `rosanegra.com.ar` y `www.rosanegra.com.ar`. Render indica qué registros DNS crear (CNAME/A) en el panel del dominio.
3. Cambiar `CORS_ORIGIN` a `https://rosanegra.com.ar` (puede llevar más de uno, separados por coma).
4. Opcional: dominio propio para fotos (`fotos.rosanegra.com.ar`) cambiando solo `FOTOS_URL_PUBLICA`. Requiere que el DNS esté en Cloudflare.

## 7. Pasar al plan pago
En Render → **Settings → Instance Type** → *Starter*. No cambia la dirección ni los datos. Antes de esto:
- La base de Neon gratis tiene límite de almacenamiento (0,5 GB) y se "duerme" tras inactividad; para uso real conviene pasar a su plan pago o a un Postgres pago de Render.
- Agregar un backup propio (`pg_dump` semanal) a un lugar fuera del hosting.

## Lista de comprobación antes de mostrarlo
- [ ] `/api/health` responde ok
- [ ] Login con el usuario de Rosa Negra
- [ ] Subir una foto y verla (confirma R2)
- [ ] Reiniciar la app y verificar que la foto y los datos siguen
- [ ] Hacer un pedido desde la tienda en el celular
- [ ] Marcarlo como pagado desde el panel
