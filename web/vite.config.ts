import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // Im Betrieb liefert das Go-Binary die App aus pb_public aus; Frontend und API teilen
    // dieselbe Herkunft. Im Entwicklungsbetrieb stellt dieser Proxy das her.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8090',
        changeOrigin: false,
      },
    },
  },
  build: {
    outDir: '../server/pb_public',
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    maxWorkers: 4,
    // Sonst sähe der Test der Dauern (animationStrength.test.ts) eine leere Datei.
    css: { include: [/tokens\.css/] },
  },
});
