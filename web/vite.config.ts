import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * En producción la clave de Google Maps no va dentro del JavaScript (se publica en un
 * repositorio público): la página la lee de /config-mapa.js, que existe solo en el servidor.
 */
const googleMapsRuntimeConfig: Plugin = {
  name: 'config-mapa',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'script', attrs: { src: '/config-mapa.js' }, injectTo: 'head-prepend' }],
};

export default defineConfig({
  plugins: [react(), googleMapsRuntimeConfig],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // Las bibliotecas cambian poco: en archivos aparte, el navegador las conserva entre versiones.
        manualChunks: {
          mapa: ['maplibre-gl'],
          google: ['@googlemaps/js-api-loader', '@googlemaps/markerclusterer'],
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
    chunkSizeWarningLimit: 1_100, // MapLibre ya pesa cerca de 1 MB
    sourcemap: process.env.GENERATE_SOURCEMAP === 'true',
  },
});
