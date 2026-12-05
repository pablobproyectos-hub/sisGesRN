import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/',
  build: {
    // El backend sirve el frontend compilado desde backend/public.
    outDir: '../backend/public',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    // host: true -> se puede abrir desde el celular por la IP de la PC en el mismo wifi.
    host: true,
    // En desarrollo, /api y /fotos van al backend: todo queda en el mismo origen.
    proxy: {
      '/api': 'http://localhost:3000',
      '/fotos': 'http://localhost:3000',
    },
  },
});
