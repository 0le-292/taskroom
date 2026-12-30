import { useQuery } from '@tanstack/react-query';
import { createElement } from 'react';
import { DEFAULT_SYMBOL, shownSymbol, type SearchableSymbol } from '@/lib/projectSymbol';

type Drawing = [
  'path' | 'circle' | 'rect' | 'line' | 'ellipse' | 'polyline',
  Record<string, string>,
][];
export interface SymbolEntry extends SearchableSymbol {
  drawing: Drawing;
}
declare const __COMMON_SYMBOLS__: SymbolEntry[];
export const commonSymbols = __COMMON_SYMBOLS__;
const drawings = new Map(commonSymbols.map(({ key, drawing }) => [key, drawing]));

export function SymbolDrawing({ entryKey, drawing }: { entryKey: string; drawing: Drawing }) {
  return (
    <svg aria-hidden="true" className="icon" data-symbol={entryKey} viewBox="0 0 24 24">
      {drawing.map(([tag, props], index) => createElement(tag, { ...props, key: index }))}
    </svg>
  );
}

/** Loads a single drawing, so the whole catalog is not needed to show a symbol. */
export function RemoteSymbol({ symbol }: { symbol: string }) {
  const { data } = useQuery({
    queryKey: ['project-symbol', symbol],
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const response = await fetch('/symbols/' + symbol.replace(':', '/') + '.json');
      // Not `null`: a passing error must not stay the folder until the next start.
      if (!response.ok) throw new Error(response.statusText);
      const drawing: unknown = await response.json();
      return Array.isArray(drawing) && drawing.length ? (drawing as Drawing) : null;
    },
  });
  const key = shownSymbol(symbol, data ? new Map([[symbol, data]]) : undefined);
  return <SymbolDrawing entryKey={key} drawing={data ?? drawings.get(DEFAULT_SYMBOL)!} />;
}

/** Project identity comes from the nearest data-project-color. An empty symbol is the folder. */
export function ProjectSymbol({ symbol }: { symbol: string }) {
  const key = shownSymbol(symbol, drawings);
  return (
    <span className="project-symbol" aria-hidden="true">
      {key !== symbol && /^(lucide|logo):[a-z0-9-]+$/.test(symbol) ? (
        <RemoteSymbol symbol={symbol} />
      ) : (
        <SymbolDrawing entryKey={key} drawing={drawings.get(key)!} />
      )}
    </span>
  );
}
