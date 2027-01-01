import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import {
  commonSymbols,
  RemoteSymbol,
  SymbolDrawing,
  type SymbolEntry,
} from '@/components/ProjectSymbol';
import { t } from '@/i18n/en';
import { DEFAULT_SYMBOL, searchSymbols } from '@/lib/projectSymbol';

/** Enough for more than two screens of the list. One letter finds thousands, more follow while scrolling. */
const PAGE = 120;

type Option = Pick<SymbolEntry, 'key' | 'title'> & Partial<SymbolEntry>;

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
  const [limit, setLimit] = useState(PAGE);
  const catalog = useQuery({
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
  const { data } = catalog;
  const entries = data ?? commonSymbols;
  // Until the catalog is there, a saved symbol outside the common ones is only known by its name.
  const selected: Option =
    entries.find((entry) => entry.key === value) ??
    (value && !data ? { key: value, title: value.split(':')[1] ?? value } : commonSymbols[0]!);
  const term = search.trim();
  const matches: Option[] = term
    ? searchSymbols(entries, term)
    : [selected, ...commonSymbols.filter((entry) => entry.key !== selected.key)];
  const symbols = term ? matches.filter((entry) => entry.key.startsWith('lucide:')) : matches;
  const logos = term ? matches.filter((entry) => entry.key.startsWith('logo:')) : [];
  const shownLogos = logos.slice(0, Math.max(0, limit - symbols.length));
  function option(entry: Option) {
    return (
      <button
        type="button"
        key={entry.key}
        title={entry.title}
        aria-label={entry.title}
        aria-pressed={selected.key === entry.key}
        onClick={() => choose(entry.key === DEFAULT_SYMBOL ? '' : entry.key)}
      >
        {entry.drawing ? (
          <SymbolDrawing entryKey={entry.key} drawing={entry.drawing} />
        ) : (
          <RemoteSymbol symbol={entry.key} />
        )}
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
          onChange={(event) => {
            setSearch(event.target.value);
            setLimit(PAGE);
          }}
          onKeyDown={(event) => {
            // Enter would save the project, long before a symbol is chosen.
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
      </label>
      <div
        className="symbol-results"
        // A list of its own inside the sheet: pulling it down must never close the sheet.
        data-base-ui-swipe-ignore=""
        key={term}
        onScroll={({ currentTarget: list }) => {
          const below = list.scrollHeight - list.scrollTop - list.clientHeight;
          if (below < list.clientHeight && limit < matches.length) setLimit(limit + PAGE);
        }}
      >
        <div className="symbol-grid">{symbols.slice(0, limit).map(option)}</div>
        {shownLogos.length > 0 ? (
          <>
            <p className="field-label">{t.projects.logos}</p>
            <div className="symbol-logos">{shownLogos.map(option)}</div>
          </>
        ) : null}
        {term && catalog.isError ? (
          <LoadError
            className="symbol-error"
            message={t.projects.symbolsLoadFailed}
            retry={() => void catalog.refetch()}
          />
        ) : term && catalog.isFetching ? (
          <p className="field-label">{t.inbox.loading}</p>
        ) : !matches.length ? (
          <p className="field-label">{t.projects.noSymbols}</p>
        ) : null}
      </div>
    </fieldset>
  );
}
