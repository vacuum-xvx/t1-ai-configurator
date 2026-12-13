import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { env } from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
    dedupe: ['react', 'react-dom'],
  },
  server: {
    proxy: {
      // Сервис цен (tools/price-feed), локально – порт 8090. Стоит раньше /api: правила берутся по порядку
      '/api/price-feed': {
        target: env.VITE_API_PROXY || 'http://localhost:8090',
        changeOrigin: true,
      },
      '/api': {
        target: env.VITE_API_PROXY || 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
});
