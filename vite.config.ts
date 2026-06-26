import { defineConfig } from 'vite';

// Vite config for the driving simulator.
// Static-only build (no backend). Per TRD §13.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    sourcemap: true,
    assetsInlineLimit: 4096,
  },
  server: {
    port: 5173,
    open: true,
  },
});
