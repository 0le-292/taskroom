import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Plugin } from 'vite';
import * as logos from 'simple-icons';

const common =
  'folder briefcase house book-open graduation-cap pencil notebook-pen package server network router shield hard-drive monitor smartphone code terminal database cloud wrench hammer car plane map-pin shopping-cart wallet chart-line calendar users user heart dumbbell person-cycling audio-lines guitar gamepad-2 camera film utensils coffee leaf paw-print gift sticky-note brick-wall sparkles star flag'.split(
    ' ',
  );

// Only the small offline selection belongs to the entry bundle. The picker gets
// a single searchable catalog, other views can request one drawing by name.
export function projectSymbols(): Plugin {
  const require = createRequire(import.meta.url);
  const nodes = require('lucide-static/icon-nodes.json') as Record<string, unknown>;
  const tags = require('lucide-static/tags.json') as Record<string, string[]>;
  const files = new Map<string, string>();
  const entries: unknown[] = [];
  function add(key: string, title: string, drawing: unknown, keywords: string[] = []) {
    const url = '/symbols/' + key.replace(':', '/') + '.json';
    if (!/^(lucide|logo):[a-z0-9-]+$/.test(key) || key.length > 80 || files.has(url)) {
      throw new Error('Invalid or duplicate project symbol ' + key);
    }
    files.set(url, JSON.stringify(drawing));
    entries.push({ key, title, drawing, keywords: keywords.join(' ') });
  }
  for (const [name, drawing] of Object.entries(nodes))
    add('lucide:' + name, name, drawing, tags[name]);
  for (const { slug, title, path } of Object.values(logos))
    add('logo:' + slug.replaceAll('_', '-'), title, [['path', { d: path }]]);
  files.set('/symbols/catalog.json', JSON.stringify(entries));
  const offline = common.map((name) => {
    if (!nodes[name]) throw new Error('Missing Lucide symbol ' + name);
    return {
      key: 'lucide:' + name,
      title: name,
      drawing: nodes[name],
      keywords: tags[name]?.join(' ') ?? '',
    };
  });
  return {
    name: 'project-symbols',
    config() {
      return { define: { __COMMON_SYMBOLS__: JSON.stringify(offline) } };
    },
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const data = files.get(request.url ?? '');
        if (!data) return next();
        response.setHeader('Content-Type', 'application/json');
        response.end(data);
      });
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'symbols/LICENSE.txt',
        source: readFileSync(require.resolve('lucide-static/LICENSE'), 'utf8'),
      });
      for (const [url, source] of files)
        this.emitFile({ type: 'asset', fileName: url.slice(1), source });
    },
  };
}
