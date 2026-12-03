import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          xlsx: ['xlsx'],
          supabase: ['@supabase/supabase-js'],
          qr: ['qrcode', 'jsqr'],
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
  },
});
