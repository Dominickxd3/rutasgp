# Contexto: ingreso con Google de la app GP Rutas y compatibilidad con SQL Server 2014

Resumen para quien (persona o IA) retome este trabajo. Rama: `feature/app-cuentas-google-y-sql2014`,
creada desde `feature/rutas-gp-entregas-y-actualizaciones` en el commit `b07bcea`, que es lo que está
**publicado en producción** (10.10.1.11) desde el 11/12/2026.

App Android relacionada: repo `Dominickxd3/apk_distribucciongp`, rama `feature/diseno-entrega` (commit `9e20882`).

## Entorno real (importante)

- Base de datos: **SQL Server 2014** (12.0.2269, nivel de compatibilidad 120) en 10.10.1.6, base `DB_GP_DistribucionML`.
  No existen `OPENJSON`, `ISJSON` ni `STRING_AGG` (este último solo se usa vía `OPENQUERY` contra 10.10.1.3, que sí lo soporta).
- Servidor de la API/web: 10.10.1.11, carpeta `C:\inetpub\wwwroot\distribucion_rutas`, servicio WinSW `DistribucionRutas`
  (puerto 3002). Logs en `daemon\logs` (los errores van a `distribucionrutas.err.log`). Configuración en `api\.env`.
- URL pública: https://distribucionrutas.duckdns.org
- **En ese servidor no se puede ejecutar `esbuild.exe`** (`spawn UNKNOWN`, errno -4094; probablemente antivirus o política),
  ni desde carpetas nuevas ni desde la publicada o los respaldos. Consecuencias:
  - `npm test` (tsx) y la compilación de la web (Vite) fallan en el servidor.
  - La API sí compila (`npm run build -w api`, usa tsc).
  - **La web publicada NO incluye la pestaña "Cuentas Google"** de este commit: se conservó el `web\dist` anterior.
  - Propuesta pendiente de aprobación: compilar la web en el servidor con `esbuild-wasm@0.28.2` (misma API, sin .exe).
- robocopy de `node_modules` puede terminar con código 9 aunque copie todos los archivos (fallan atributos de 2 carpetas):
  revisar la fila "Archivos" del resumen, no solo el código.

## Cambios de esta rama (sobre la base anterior)

| Commit | Qué hace |
|---|---|
| `4d66bfc` | `POST /api/mobile/auth/google`: valida el idToken de Google (RS256 contra las llaves de Google, emisor, audiencia `GOOGLE_CLIENT_IDS`, vigencia) sin dependencias nuevas (`api/src/common/auth/google-id-token.ts`). |
| `a5cf868` | Compatibilidad SQL Server 2014: la lista de celulares ya no usa `OPENJSON` (tabla `VALUES` parametrizada en `mobile-device.service.ts`); `023_entregas_moviles.sql` sin `CHECK (ISJSON(...))`. |
| `bbe4c36` | Corrige el WHERE del login con Google (faltaba `@email`, daba HTTP 500). La prueba ahora verifica que cada parámetro declarado aparezca en el SQL. |
| `b07bcea` | Cuentas de Google **separadas del ERP** con aprobación desde la web (detalle abajo). |

## Cómo funciona "Ingresar con Google" (desde `b07bcea`)

1. La app (Credential Manager) obtiene un idToken con el **ID de cliente web**
   `508188004586-3euc683q84v6uopnr1c7rur74a5m1agr.apps.googleusercontent.com` (proyecto Google Cloud `gesdocument-516320`)
   y lo envía con `deviceId` y `deviceModel` a `POST /api/mobile/auth/google`.
2. La API valida el token y registra la cuenta en `dbo.GPS_CuentasGoogleMoviles` (MERGE por `google_sub`).
   También da de alta el celular en `GPS_DispositivosMoviles` si no existía, para poder asignarle camión.
3. Estado de la cuenta:
   - `PENDIENTE` (primera vez) → 403 "Tu solicitud de acceso fue enviada…". La app muestra ese mensaje.
   - `RECHAZADA` → 403 "Esta cuenta de Google no tiene acceso…".
   - `APROBADA` → mismo JSON que `/auth/login`; token con `sub = correo` y `src: 'google'`.
4. `POST /api/mobile/auth/refresh` con un token `src: 'google'` exige que la cuenta siga `APROBADA`
   (quitar el acceso corta la sesión en la siguiente renovación, no al instante; para cortarlo ya: retirar el celular).
5. Ya **no** se busca el correo en `Tab_SYS_Usuarios`. El login con usuario/contraseña del ERP (`/auth/login`) no cambió.

Rutas para la web (requieren `x-api-key`; los tokens móviles no tienen acceso):
- `GET /api/mobile/google-accounts` — pendientes primero.
- `PUT /api/mobile/google-accounts/:id/status` con `{ "status": "APROBADA" | "RECHAZADA" | "PENDIENTE" }`.

Web: `web/src/features/celulares/components/GoogleAccountsList.tsx` y una pestaña "Cuentas Google" en
`MobileDevicesPage.tsx` (aprobar, rechazar, quitar acceso, ir a asignar camión al celular). **No publicada** (ver esbuild).

Mientras tanto se aprueba por SQL:

```sql
UPDATE dbo.GPS_CuentasGoogleMoviles
SET estado = 'APROBADA', revisado_utc = sysutcdatetime(), revisado_por = 'dortiz'
WHERE id_cuenta = 1;
```

## Scripts SQL (en `database/`, ya aplicados en producción)

- `023_entregas_moviles.sql` — `GPS_EntregasMoviles` (versión sin `ISJSON`).
- `024_estados_ubicacion_moviles.sql` — `GPS_EstadosUbicacionMovil`.
- `025_cuentas_google_moviles.sql` — `GPS_CuentasGoogleMoviles` (`estado` PENDIENTE/APROBADA/RECHAZADA, único por `google_sub`).

## Google Cloud (proyecto `gesdocument-516320`)

- Cliente **web** (el que usan la app y `GOOGLE_CLIENT_IDS` en `api\.env`): `…3euc683q84v6uopnr1c7rur74a5m1agr…`.
- Cliente **Android** (solo debe existir; no se configura en ningún lado): paquete `com.grupopecuario.gpscamiones`.
  - SHA-1 producción (`gp-rutas-release.jks`): `41:0D:EB:6C:7B:5D:E1:43:8B:95:9C:86:9B:65:C9:F3:82:03:F2:90`
  - SHA-1 desarrollo (debug.keystore de la PC de desarrollo): `CB:14:A7:79:C8:B9:2E:47:44:53:2A:52:BD:5C:79:79:0B:31:28:37`
- El secreto del cliente web nunca va en la app ni en este repositorio.

## Publicación

Bloque PowerShell 5.1 (administrador en 10.10.1.11) que clona el commit exacto en una carpeta de preparación,
copia `node_modules` del respaldo más reciente, `npm install`, compila (solo API si esbuild no corre), respalda en
`C:\inetpub\respaldos_distribucion_rutas\`, reemplaza, conserva `.env`/daemon, agrega `GOOGLE_CLIENT_IDS` si falta,
reinicia, verifica `/api/health`, `auth/google` (400 sin token) y `deliveries/batch` (401), y revierte si algo falla.
Ver `INSTRUCCIONES_DESPLIEGUE_CLAUDE.md` en la PC de desarrollo (no versionado).

## Pendientes

1. Publicar la web (pestaña Cuentas Google): resolver esbuild en el servidor (esbuild-wasm) o compilar en otra máquina.
2. El campo `modelo` llegó vacío en la primera solicitud aunque la app envía `deviceModel`: revisar.
3. Regenerar y firmar el APK de producción con los cambios de la app (`9e20882`).
4. Eventos de la app con tipo ARRIVAL_REGISTERED, NAVIGATION_REQUESTED, PHOTO_CAPTURED, SIGNATURE_CAPTURED y
   DELIVERY_CONFIRMED quedan en el celular: la web aún no tiene ruta para recibirlos.
