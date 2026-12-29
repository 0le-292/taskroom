import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { paletteCss } from './src/styles/palette';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'taskroom-palette',
      transformIndexHtml() {
        return [{ tag: 'style', injectTo: 'head', children: paletteCss() }];
      },
    },
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // Außer dem Web nur die Farben der iPhone-App, für den Vergleich in iphoneColors.test.ts.
    fs: { allow: ['.', '../ios/Shared'] },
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
