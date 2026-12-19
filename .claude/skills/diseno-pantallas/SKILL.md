---
name: diseno-pantallas
description: Reglas de diseño y verificación visual para las pantallas web de Distribución de rutas (React + PrimeReact + SCSS, panel junto al mapa MapLibre). Úsala antes de crear o rediseñar una pantalla, un panel, una tabla, tarjetas o filtros en web/src, y antes de dar por terminado un cambio visual.
---

# Diseño de pantallas — Distribución de rutas

Aplicación de operación logística: la usan coordinadores en escritorio y personal en celular,
con datos reales del ERP (nombres largos, cientos de pedidos, decenas de camiones).
El diseño debe priorizar **leer rápido y no equivocarse**, no la decoración.

## 1. Estructura de la aplicación

- `web/src/plantilla/AppLayout.tsx`: barra lateral + `app-content-panel` (380 px, `--content-panel-width`) + `MonitoringMap`.
- Pantallas de trabajo con muchos datos (ej. `/distribucion/asignacion`) usan `app-content-panel--full`:
  ocupan todo el ancho y el mapa se abre solo con el botón «Ver mapa» (contexto del `Outlet`: `mapVisible`, `toggleMap`).
  Nunca ocultar el mapa con `display: none`: se deja con ancho 0 para que MapLibre se redimensione al volver.
- Móvil (≤ 900 px): el panel ocupa toda la pantalla y la barra superior tiene el botón «Mapa».
  El panel va con `z-index: 600` para quedar sobre los controles del mapa (500).
- Cada pantalla tiene su propio `.scss` junto al componente; los tokens globales están en `web/src/estilos/_tokens.scss`.

## 2. Tokens visuales

| Uso | Valor |
| --- | --- |
| Texto principal | `#000000` (`$ink`) |
| Texto secundario | `#5e5e5e` (`$muted`) |
| Bordes / separadores | `#e2e2e2` (`$line`) |
| Fondo suave | `$soft` |
| Acción principal y opción activa | negro `$ink` con texto blanco, botones tipo píldora; nada de azul salvo los puntos para editar geocercas |
| Estado pendiente (sin camión, falta dato) | ámbar `#f59e0b` sobre `#fef3c7` |
| Estado peligro (anulado, error) | rojo `#dc2626` sobre `#fee2e2` |
| Correcto | verde `#16a34a` |

- Fuente: Inter (`$font-stack`). Tamaño base del panel ~0.86rem; etiquetas 0.72rem en mayúsculas solo para encabezados de tabla.
- Radios: 8 px controles, 12 px tarjetas. Sombras solo suaves (`$shadow-soft`).
- Íconos: PrimeIcons (`pi pi-truck`, `pi pi-map`, `pi pi-mobile`…). El celular nunca se representa con un ícono de camión.
- Números (kg, conteos) con `font-variant-numeric: tabular-nums` y alineados a la derecha.

## 3. Reglas de contenido

- Identificar cada registro por el dato que usa el negocio (ej. **número de venta** del pedido), no por IDs internos del ERP.
- Mostrar **nombres** del ERP (cliente, grupo, supervisor, ruta) cuando existan; si solo hay código, `Código X`; si no hay nada, un texto gris («Sin supervisor»), nunca vacío.
- Textos largos: 1 línea con `text-overflow: ellipsis` en tablas (con `title` para verlo completo) o 2 líneas con `-webkit-line-clamp` en tarjetas. Nunca dejar que empujen columnas.
- Los vehículos `CEL-xxxx` son celulares (solo guardan su recorrido para compararlo con un camión): no se ofrecen como camiones para pedidos ni en selectores de camión.
- Textos en español, con tildes y concordancia («1 pedido seleccionado», «3 pedidos seleccionados»).

## 4. Patrones de layout

- **Muchos registros en escritorio:** tabla compacta (grid CSS por fila, encabezado `position: sticky`), no tarjetas grandes.
- **Móvil:** la misma fila se convierte en tarjeta con `grid-template-areas`; **nunca desplazamiento horizontal** de la página.
- Usar consultas de contenedor (`container-type: inline-size` + `@container (max-width: 720px)`) para que el diseño responda al ancho del panel, no solo de la ventana.
- Acciones principales (selección, camión elegido, Confirmar) en una barra **fija abajo** siempre visible.
- Filtros: en escritorio en una fila; en móvil búsqueda visible + botón «Filtros (n)» que despliega el resto.
- Pestañas: con contador; en móvil etiquetas cortas para que entren las tres sin desplazamiento.
- Listas largas de tarjetas en un contenedor con scroll: si es `display: grid`, poner `grid-auto-rows: max-content`;
  si es flex en columna, `flex-shrink: 0` en los hijos. Si no, las tarjetas con `overflow: hidden` se aplastan a 0 px.
- Ordenar para que lo relevante quede arriba (ej. camiones con carga primero, vacíos al final).
- Especificidad: las reglas genéricas del contenedor (`.dispatch label {…}`) ganan a una clase sola; usar `.pantalla .clase`.

## 5. Accesibilidad mínima

- Controles con `<label>` o `aria-label`; tablas hechas con div llevan `role="table"/"row"/"cell"`.
- Pestañas con `role="tab"` y `aria-selected`; botones que despliegan con `aria-expanded`.
- Estados de carga/actualización con `role="status"`. Contraste suficiente: no texto gris claro sobre fondo gris.

## 6. Verificación antes de entregar

1. Datos simulados **realistas y extremos**: nombres y productos muy largos, registros sin camión o sin nombre,
   anulados, uno no editable, **muchos** registros (≥ 60) y **muchos** camiones (≥ 40, incluyendo un `CEL-`).
   Una API simulada en Node en el puerto 3000 sirve (el proxy de Vite apunta a 127.0.0.1:3000).
2. Revisar en la vista previa a **1600×900**, **1280×800** y **375×812** (móvil):
   - `document.documentElement.scrollWidth === innerWidth` (sin scroll horizontal);
   - la barra de acciones visible sin desplazarse;
   - ninguna tarjeta o fila con altura casi 0.
3. Probar la acción principal de punta a punta (seleccionar → confirmar → ver el resultado).
4. `npm run typecheck`, `npm test` y `npm run build -w web` sin errores.
5. Entregar capturas de escritorio y móvil y decir qué falta validar con datos reales del ERP.
6. No desplegar en producción sin que el usuario lo pida; no cambiar SQL, roles ni accesos por un cambio de diseño.
