/**
 * WEGWERF-MUSTER: `pnpm muster` startet es, `pnpm muster:build` schreibt es als eine einzige Datei nach
 * docs/muster/libraries/index.html.
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import { mergeConfig, type Plugin, type UserConfig } from 'vite';

import app from './vite.config';

const pfad = (ziel: string): string => fileURLToPath(new URL(ziel, import.meta.url));
const zwischen = pfad('./node_modules/.tmp/muster/');

const eineDatei: Plugin = {
  name: 'eine-datei',
  closeBundle() {
    const lies = (datei: string): string => readFileSync(zwischen + datei, 'utf8');
    const html = lies('muster.html')
      .replace(
        /<script type="module"[^>]*src="\.?\/?([^"]+)"[^>]*><\/script>/,
        // `</script>` im Code würde die Seite zerreißen.
        (_, datei: string) =>
          `<script type="module">${lies(datei).replaceAll('</script', '<\\/script')}</script>`,
      )
      .replace(
        /<link rel="stylesheet"[^>]*href="\.?\/?([^"]+)"[^>]*>/,
        (_, datei: string) => `<style>${lies(datei)}</style>`,
      );
    mkdirSync(pfad('../docs/muster/libraries/'), { recursive: true });
    writeFileSync(pfad('../docs/muster/libraries/index.html'), html);
    rmSync(zwischen, { recursive: true });
  },
};

export default mergeConfig(app, {
  base: './',
  plugins: [eineDatei],
  server: { open: '/muster.html' },
  build: {
    outDir: zwischen,
    emptyOutDir: true,
    assetsInlineLimit: 10_000_000,
    cssCodeSplit: false,
    modulePreload: false,
    rolldownOptions: { input: pfad('./muster.html') },
  },
} satisfies UserConfig);
