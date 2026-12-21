# Monitoreo de flota en tiempo real

Adaptación del visor original a una aplicación tipada:

- **API:** NestJS sobre Fastify + Node.js + TypeScript + SQL Server (`mssql`)
- **Web:** React 18 + TypeScript + SCSS + PrimeReact + MapLibre GL JS
- **Mapa:** OpenFreeMap (estilo vectorial Positron) con datos de OpenStreetMap; Google Maps opcional
- **Predicciones:** FastAPI, definido y apagado ([aprendizajeAutomatico](aprendizajeAutomatico/README.md))

## Despliegue en Windows Server

La version actual publica el tablero React y la API NestJS desde el mismo servicio.
Configure api/.env.production, ejecute npm run build:production y npm start.
El instalador de arranque y los pasos completos estan en [la guia de despliegue](docs/DEPLOY.md).

## Arquitectura

```
api/  ->  GET /api/fleet/units  ->  MysqlRastreo.php (feed original)
web/  ->  consume /api/fleet/units cada 5 s y dibuja los marcadores
```

El frontend nunca llama al servidor GPS directamente. Esto evita el bloqueo por
CORS/mixed content (el feed es HTTP), oculta el `id_usuario` y permite cachear
las respuestas cuando varios operadores tienen el tablero abierto.

### Carpetas

Es un monolito: una sola API y una sola web, separadas por módulos del negocio.

```
api/src/
  balanceador/     reparte peticiones entre copias de la API (opcional)
  baseDatos/       conexión a SQL Server
  comun/           autenticacion, decoradores, guardias, gps, http
  configuracion/   variables de entorno
  servidorWeb/     entrega la web compilada y las actualizaciones de la app
  modulos/<modulo>/
    controladores/ rutas HTTP: validan y delegan
    servicios/     reglas del negocio y lectura/escritura de sus datos
    consultas/     SQL extenso
    utilidades/    cálculos sin base de datos ni red
    validaciones/  tipos/  dto/
web/src/
  compartido/  configuracion/  contexto/  estilos/  hooks/  plantilla/  utilidades/
  modulos/<modulo>/ componentes, paginas, hooks, servicios, tipos, utilidades
aprendizajeAutomatico/   servicio FastAPI
```

Reglas: carpetas en español, sin ñ y en camelCase; ningún archivo de código pasa de 700 líneas
(lo comprueba `npm test`); un servicio, una responsabilidad. Por ejemplo, en `recorridos`:
`trips.service` consulta, `trip-consolidation.service` guarda y `trip-audit.service` revisa la integridad.

### Balanceador de carga

Con `API_COPIES=3` en `api/.env.production`, `npm start` inicia el balanceador en el puerto de siempre y tres
copias de la API en puertos internos. No hay que cambiar IIS ni el servicio de Windows.

- Las consultas van a la copia con menos peticiones en curso. Si una se cae, responde otra y la caída se reinicia sola.
- La copia **principal** es la única que recolecta el GPS, recibe las escrituras y atiende `/api/mobile`, `/api/maps` y
  `/api/fleet`, que guardan datos en memoria. Si se reinicia, esas rutas responden 503 unos segundos.
- `THROTTLE_LIMIT` y el máximo de conexiones a SQL Server aplican a cada copia.
- Reparte carga dentro de **un** servidor: no protege si ese equipo se apaga.

### Mapa

Se puede elegir entre OpenStreetMap, Google Maps y satélite. Google necesita `GOOGLE_MAPS_API_KEY` en el `.env` de la API;
la clave nunca llega al navegador. Al alcanzar `GOOGLE_MAPS_DAILY_TILE_LIMIT` o `GOOGLE_MAPS_MONTHLY_TILE_LIMIT`, o si
Google falla, el mapa vuelve solo a OpenStreetMap. El consumo se consulta en `GET /api/maps/usage`.

El módulo usa **MapLibre GL JS** con el estilo vectorial
`https://tiles.openfreemap.org/styles/positron`. La vista inicial se centra en
**Grupo Pecuario S.A.C., Av. Canto Bello 177, San Juan de Lurigancho 15408,
Lima, Perú** a zoom **16**, inclinación **0°** y orientación **0°**.

La URL del estilo y la vista inicial se configuran en `web/.env` (creado por
`npm run setup` a partir de `web/.env.example`):

```dotenv
VITE_MAP_STYLE_URL=https://tiles.openfreemap.org/styles/positron
VITE_MAP_CENTER_LAT=-11.9805473
VITE_MAP_CENTER_LNG=-77.0138466
VITE_MAP_ZOOM=16
VITE_MAP_PITCH=0
VITE_MAP_BEARING=0
```

Al cambiar `VITE_MAP_STYLE_URL` se puede usar otro proveedor compatible con
MapLibre (por ejemplo MapTiler) sin modificar los componentes. Si la variable no
se define, la aplicación usa OpenFreeMap Positron por defecto.

OpenFreeMap no exige API key ni tarjeta para el uso inicial, pero **no implica
que toda la infraestructura sea gratuita e ilimitada**: el software libre, los
servicios públicos, el alojamiento y el tráfico tienen costos operativos y
condiciones de uso. No se descargan mosaicos masivamente y la atribución del
estilo y de OpenStreetMap se mantiene visible en el mapa.

### Endpoints

| Método | Ruta | Auth | Descripción |
| --- | --- | --- | --- |
| `GET` | `/api/fleet/units` | API key | Snapshot de la flota |
| `GET` | `/api/fleet/units?refresh=true` | API key | Fuerza consulta al GPS |
| `GET` | `/api/trips?date=YYYY-MM-DD` | API key | Recorridos consolidados por fecha |
| `POST` | `/api/trips/consolidate` | API key | Reconsolida recorridos y paradas (idempotente) |
| `GET` | `/api/trips/audit` | API key | Auditoría de integridad de recorridos y paradas |
| `GET` | `/api/trips/{id}/stops` | API key | Paradas y evidencia de un recorrido |
| `GET` | `/api/trips/stops/sample?date=...` | API key | Muestra estratificada para validación manual |
| `GET` | `/api/maps/providers` | API key | Mapas disponibles y motivo si alguno no lo está |
| `GET` | `/api/maps/usage` | API key | Imágenes pedidas a Google hoy y en el mes |
| `GET` | `/api/predictions/status` | API key | Si hay un modelo de predicción disponible |
| `GET` | `/api/health` | pública | Healthcheck |
| `GET` | `/api/docs` | pública | Swagger UI |
| `GET` | `/api/docs-json` | pública | Contrato OpenAPI 3 |

La documentación interactiva está en **http://localhost:3000/api/docs**.

### Autenticación

La web pide usuario y contraseña del ERP (`Tab_SYS_Usuarios`, solo administradores activos).
La sesión dura `AUTH_WEB_TTL_HOURS` y viaja en una cookie que la página no puede leer. La web
**no lleva ninguna clave** en su código.

| Ruta | Uso |
| --- | --- |
| `POST /api/acceso/login` | Inicia sesión; 5 intentos fallidos bloquean el usuario 10 minutos |
| `POST /api/acceso/google` | Inicia sesión con una cuenta de Google aprobada como administrador en Celulares GPS |
| `GET /api/acceso/sesion` | Usuario con sesión abierta, o `null` |
| `POST /api/acceso/salir` | Cierra la sesión |

Otros sistemas entran con la clave `API_KEY` en el header `x-api-key: <clave>`. La app móvil usa su
propio token, que solo abre sus rutas. En producción `API_KEY` y `AUTH_SECRET` son obligatorias, y
la web debe abrirse por HTTPS para que la sesión se guarde.

Errores: `401` clave ausente/incorrecta, `429` rate limit excedido.

### Contrato de la API

`GET /api/fleet/units?refresh=true`

```json
{
  "units": [
    {
      "idUnidad": "1084",
      "placa": "CJS-722",
      "cliente": "GRUPO PECUARIO SAC",
      "estadoMotor": "Encendido",
      "motorEncendido": true,
      "velocidad": 22,
      "latitud": -12.0700016,
      "longitud": -76.9726266,
      "orientacion": 22,
      "bateria": 13.53,
      "kilometraje": 0,
      "fecha": "2026-10-21 12:35:13"
    }
  ],
  "total": 27,
  "moving": 3,
  "stopped": 24,
  "updatedAt": "2026-10-21T17:37:06.000Z",
  "stale": false
}
```

- El feed usa `action=listar_unidades_asignadas`, que entrega **todas** las
  unidades asignadas (27 al momento de la integración) con su última posición.
  `listar_unidades_asignadas_actual` solo devuelve las que reportaron en los
  últimos minutos; por eso el total variaba entre 4 y 12.
- Las 27 unidades se cargan de una sola vez (la tabla no pagina); el panel
  lateral tiene scroll propio.
- `listar_unidades_asignadas` no incluye el nombre del cliente. La API consulta
  en paralelo `listar_unidades_asignadas_actual` y guarda el mapeo
  unidad → cliente en memoria. Para unidades que nunca han reportado, el campo
  `cliente` es `null` y la interfaz simplemente lo omite.
- Las unidades sin coordenadas válidas se descartan.
- Si el proveedor falla, se devuelve la última copia con `"stale": true`.
- `refresh=true` fuerza la consulta (con un mínimo de 1.5 s entre llamadas).
- El frontend refresca automáticamente cada 5 s: no hace falta recargar la página.

## Requisitos

- Node.js >= 20.19 (recomendado 22 LTS; Vite 7 no soporta versiones anteriores)
- npm >= 10

## Puesta en marcha

```bash
npm install          # en la raíz, no dentro de api/ ni web/
npm run setup        # crea api/.env y web/.env si no existen (Windows-friendly)
npm run dev
```

- Web: http://localhost:5173
- API: http://localhost:3000/api/fleet/units
- Docs: http://localhost:3000/api/docs

Comprueba que todo responde con `npm run verify`.

> ¿Vas a entregar el proyecto a otra persona? Usa
> **[GUIA_ENTREGA.md](GUIA_ENTREGA.md)**: instalación paso a paso y solución de
> problemas comunes.

## Scripts

| Comando            | Descripción                             |
| ------------------ | --------------------------------------- |
| `npm run setup`    | Crea `api/.env` y `web/.env` si no existen |
| `npm run dev`      | API con watch + Vite en paralelo        |
| `npm run verify`   | Comprueba que la API responde           |
| `npm run build`    | Compila NestJS y el bundle de React     |
| `npm run typecheck`| Verifica tipos en ambos paquetes        |
| `npm run start`    | Arranca la API ya compilada             |

## Variables de entorno (`api/.env`)

| Variable                | Default | Descripción                          |
| ----------------------- | ------- | ------------------------------------ |
| `PORT`                  | `3000`  | Puerto de NestJS                     |
| `CORS_ORIGIN`           | `http://localhost:5173` | Orígenes permitidos (separados por coma) |
| `API_KEY`               | *(vacía)* | Clave para `x-api-key`. **Obligatoria en producción** |
| `AUTH_SECRET`           | *(vacía)* | Firma las sesiones de la web y la app. **Obligatoria en producción** |
| `AUTH_WEB_TTL_HOURS`    | `12`    | Horas que dura la sesión de la web   |
| `SOPORTE_WHATSAPP`      | *(vacía)* | Número de Sistemas en «¿Olvidaste tu contraseña?» y «Pídelo a Sistemas» |
| `TRUST_PROXY`           | `false` | `true` detrás de Nginx/balanceador   |
| `SWAGGER_ENABLED`       | `true`  | Publica `/api/docs`                  |
| `API_COPIES`            | `1`     | Copias de la API detrás del balanceador (2 a 8) |
| `GOOGLE_MAPS_API_KEY`   | *(vacía)* | Activa los mapas de Google           |
| `ML_ENABLED`            | `false` | Conecta el servicio de predicciones  |
| `THROTTLE_TTL_MS`       | `60000` | Ventana del rate limit               |
| `THROTTLE_LIMIT`        | `120`   | Peticiones por IP y ventana          |
| `FLEET_SOURCE_URL`      | `listar_unidades_asignadas` | URL completa del proveedor GPS (27 unidades) |
| `FLEET_LIVE_SOURCE_URL` | derivada de `FLEET_SOURCE_URL` | Feed de posiciones actuales (solo para nombres de cliente) |
| `UPSTREAM_TIMEOUT_MS`   | `10000` | Timeout de la petición al GPS        |
| `CACHE_TTL_MS`          | `4000`  | Vigencia del cache en el servidor    |
| `POLL_MIN_INTERVAL_MS`  | `1500`  | Mínimo entre refrescos forzados      |

Genera una clave con:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Si el proveedor cambia de usuario o endpoint, solo se edita `FLEET_SOURCE_URL`.

## Variables de entorno del mapa (`web/.env`)

| Variable                | Default | Descripción |
| ----------------------- | ------- | ----------- |
| `VITE_MAP_STYLE_URL`    | `https://tiles.openfreemap.org/styles/positron` | Estilo vectorial de MapLibre |
| `VITE_MAP_CENTER_LAT`   | `-11.9805473` | Latitud inicial (Grupo Pecuario S.A.C.) |
| `VITE_MAP_CENTER_LNG`   | `-77.0138466` | Longitud inicial (Grupo Pecuario S.A.C.) |
| `VITE_MAP_ZOOM`         | `16`    | Zoom inicial |
| `VITE_MAP_PITCH`        | `0`     | Inclinación inicial en grados |
| `VITE_MAP_BEARING`      | `0`     | Orientación inicial en grados |

Todas son opcionales: si no existe `web/.env`, la aplicación usa estos valores
por defecto. El cambio de proveedor de mapas se hace solo con
`VITE_MAP_STYLE_URL`. Vite incorpora estas variables en tiempo de compilación,
así que después de cambiarlas hay que volver a ejecutar `npm run build`.

## Producción

Guía completa (Docker, Nginx, Railway/Render, HTTPS, rotación de claves y
ejemplos de consumo en curl/Node/Python): **[docs/DEPLOY.md](docs/DEPLOY.md)**.

Resumen:

```bash
npm run build
npm run start          # sirve la API en :3000
```

Con Docker:

```bash
docker build -f api/Dockerfile -t flota-api .
docker run -p 3000:3000 --env-file api/.env flota-api
```

Publica `web/dist` en cualquier hosting estático y enruta `/api` hacia NestJS
(Nginx, Traefik, etc.). Para apuntar a otra URL de API sin proxy:

```bash
# web/.env.production
VITE_API_BASE_URL=https://api.tudominio.com/api
```

> Si activas `API_KEY`, el dashboard no puede enviarla desde el navegador.
> Configura Nginx para inyectar el header en el proxy (ver `docs/DEPLOY.md` §4).

## Notas

- El feed original devuelve datos personales de clientes. Define `API_KEY`
  antes de exponer la API en cualquier entorno público.
- `id_usuario` queda únicamente en el servidor; el frontend nunca lo ve.
- La rotación del camión usa el campo `orientacion` del proveedor.
