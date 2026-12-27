import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // Same-origin in development, as in production where Express serves the build.
    proxy: { '/api': process.env.API_URL ?? 'http://localhost:8787' },
  },
});
