import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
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
          react: ['react', 'react-dom', 'react-router-dom'],
        },
      },
    },
    chunkSizeWarningLimit: 1_100, // MapLibre ya pesa cerca de 1 MB
    sourcemap: process.env.GENERATE_SOURCEMAP === 'true',
  },
});
