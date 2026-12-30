import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { commonSymbols, SymbolDrawing, type SymbolEntry } from '@/components/ProjectSymbol';
import { t } from '@/i18n/en';
import { DEFAULT_SYMBOL } from '@/lib/projectSymbol';

export function SymbolPicker({
  value,
  choose,
  disabled,
}: {
  value: string;
  choose: (key: string) => void;
  disabled: boolean;
}) {
  const [search, setSearch] = useState('');
  const { data } = useQuery({
    queryKey: ['symbol-catalog'],
    retry: false,
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<SymbolEntry[]> => {
      const response = await fetch('/symbols/catalog.json', { signal });
      if (!response.ok) throw new Error(response.statusText);
      const entries: unknown = await response.json();
      if (!Array.isArray(entries)) throw new Error('Invalid symbol catalog');
      return entries as SymbolEntry[];
    },
  });
  const entries = data ?? commonSymbols;
  const selected = entries.find((entry) => entry.key === value) ?? commonSymbols[0]!;
  const term = search.trim().toLowerCase();
  const matches = term
    ? entries.filter(
        ({ key, title, keywords }) =>
          [key.split(':')[1], title, title.replaceAll('-', ' ')]
            .join(' ')
            .toLowerCase()
            .includes(term) || (' ' + keywords.toLowerCase()).includes(' ' + term),
      )
    : [selected, ...commonSymbols.filter((entry) => entry.key !== selected.key)];
  const symbols = term ? matches.filter((entry) => entry.key.startsWith('lucide:')) : matches;
  const logos = term ? matches.filter((entry) => entry.key.startsWith('logo:')) : [];
  function option(entry: SymbolEntry) {
    return (
      <button
        type="button"
        key={entry.key}
        title={entry.title}
        aria-label={entry.title}
        aria-pressed={selected.key === entry.key}
        onClick={() => choose(entry.key === DEFAULT_SYMBOL ? '' : entry.key)}
      >
        <SymbolDrawing entryKey={entry.key} drawing={entry.drawing} />
        {term && entry.key.startsWith('logo:') ? entry.title : null}
      </button>
    );
  }
  return (
    <fieldset className="symbol-picker" disabled={disabled}>
      <legend className="field-label">{t.projects.symbol}</legend>
      <label className="symbol-search">
        <Icon name="search" />
        <input
          placeholder={t.projects.searchSymbols}
          aria-label={t.projects.searchSymbols}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <div className="symbol-results" key={term}>
        <div className="symbol-grid">{symbols.map(option)}</div>
        {logos.length > 0 ? (
          <>
            <p className="field-label">{t.projects.logos}</p>
            <div className="symbol-logos">{logos.map(option)}</div>
          </>
        ) : null}
        {!matches.length ? <p className="field-label">{t.projects.noSymbols}</p> : null}
      </div>
    </fieldset>
  );
}
