// Copiar como config-mapa.js en la carpeta física del sitio de IIS (fuera de dist y del
// repositorio) y poner la clave. IIS lo entrega en /config-mapa.js antes del proxy a Node.
// La clave NO es secreta (el navegador la lee): protegerla en Google Cloud restringiéndola
// por referente HTTP (dominio de la web), por API (Maps JavaScript API y Places API (New))
// y con un tope diario de solicitudes.
window.__GP_MAPA__ = { googleMapsKey: '' };
