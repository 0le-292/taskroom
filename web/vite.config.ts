import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import react from '@vitejs/plugin-react';
import { projectSymbols } from './projectSymbols';
import { paletteCss } from './src/styles/palette';
import { defineConfig } from 'vitest/config';

// The first paint cannot wait for the stylesheet or the application bundle.
function initialSurface(look: 'light' | 'dark'): string {
  const tokens = readFileSync(new URL('./src/styles/tokens.css', import.meta.url), 'utf8');
  const block = tokens.split(`[data-appearance='${look}']`)[1]?.split('}')[0];
  const surface = /--surface:\s*(#[0-9a-f]{6});/i.exec(block ?? '')?.[1];
  if (!surface) throw new Error(`Missing --surface for ${look} in tokens.css`);
  return surface;
}

export default defineConfig({
  plugins: [
    react(),
    projectSymbols(),
    {
      name: 'taskroom-palette',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return {
            html: html
              .replaceAll('__LIGHT_SURFACE__', initialSurface('light'))
              .replaceAll('__DARK_SURFACE__', initialSurface('dark')),
            tags: [{ tag: 'style', injectTo: 'head', children: paletteCss() }],
          };
        },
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
