# Distribución de rutas: reglas del proyecto

> Este archivo puede terminar en un repositorio público: aquí no van IPs, nombres de servidores, rutas internas,
> usuarios, contraseñas ni claves.

## Arquitectura

- **Monolito**: una sola API (NestJS 11 sobre Fastify) y una sola web (React 18 + Vite), en el mismo repositorio.
  No partir en microservicios ni agregar servicios nuevos sin pedirlo. El servicio de predicciones (FastAPI) existe
  pero está apagado.
- **Separado por módulos del negocio**: `api/src/modulos/<modulo>/` y `web/src/modulos/<modulo>/`. Lo compartido va
  en `api/src/comun/` y `web/src/compartido/`. Un módulo no entra en las carpetas internas de otro sin pasar por lo
  que ese módulo exporta.
- **Capas dentro de un módulo de la API** (separación de responsabilidades, principios SOLID):
  - `controladores/`: solo HTTP (rutas, leer parámetros, validar, llamar al servicio). **Sin SQL ni lógica de negocio.**
  - `servicios/`: casos de uso y acceso a datos (SQL). Un servicio, una responsabilidad.
  - `utilidades/`: funciones puras, sin base de datos ni NestJS, con su prueba `*.test.ts` al lado.
  - `validaciones/`: validación de lo que entra. `tipos/`: interfaces y tipos.
- **Web**: `paginas/`, `componentes/`, `hooks/`, `servicios/` (llamadas a la API) y `utilidades/`.
- **CRUD**: las altas, cambios y bajas pasan por un servicio del módulo dueño de la tabla. No se borra historial:
  los eventos se marcan (`DESCARTADO`) o se cierran con fecha; nunca `DELETE` de datos GPS o de eventos.

## Nombres y tamaño

- Carpetas en **español, sin ñ, en camelCase** (`dispositivosMoviles`, `ajusteVial`, `controladores`).
- Archivos: seguir la convención que ya usa cada carpeta (hoy, `kebab-case.tipo.ts` en la API y `PascalCase.tsx`
  en los componentes de la web). Variables y funciones en camelCase; clases y componentes en PascalCase.
- Comentarios y textos para el usuario en español.
- **Ningún archivo de código (`.ts`, `.tsx`, `.scss`) pasa de 700 líneas.** Lo exige `api/src/comun/limite-lineas.test.ts`.
  Si un archivo se acerca al límite, se divide por responsabilidad, no se compacta.

## Base de datos

- La base propia del sistema está en **SQL Server 2014**. Nada de `ISJSON`, `OPENJSON`, `STRING_AGG`,
  `STRING_SPLIT`, `TRIM`, `CONCAT_WS`, `DROP ... IF EXISTS` ni otras funciones posteriores a 2014.
- El ERP está en **SQL Server 2022**, pero el sistema solo lo **lee**. Nunca escribir en tablas del ERP.
- Cambios de estructura: script numerado en `database/NNN_descripcion.sql`, que se pueda ejecutar más de una vez
  (`IF OBJECT_ID(...) IS NULL`, `IF COL_LENGTH(...) IS NULL`). No se aplican desde el código.
- Triggers con `SET NOCOUNT ON`: la API lee `rowsAffected`.

## Despliegue

- Producción: Windows Server 2019 con **IIS como proxy inverso** (HTTPS) hacia la API Node, que también sirve la web.
- La web se compila en la PC de desarrollo (el servidor bloquea `esbuild.exe`) y se publica sin claves en una rama
  aparte. Comprobar la dirección de la API antes de publicar.
- Se publica siempre un commit exacto. `.env` nunca se copia a GitHub ni a documentos.

## Antes de dar por terminado un cambio

- `npm run typecheck` y `npm test` en verde (salvo fallos ya conocidos, que se dicen).
- `graphify update .` para mantener el grafo al día.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
