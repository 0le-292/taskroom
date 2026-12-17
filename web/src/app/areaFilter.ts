import { createContext } from 'react';

import { AREAS } from '@/lib/tasks';
import type { AreaFilter } from '@/lib/workset';

export const areaFilterOptions = ['all', ...AREAS] as const;
export const AreaFilterContext = createContext<AreaFilter>('all');

const areaFilterKey = 'taskroom.areaFilter';

export function readAreaFilter(): AreaFilter {
  try {
    const saved = localStorage.getItem(areaFilterKey);
    return areaFilterOptions.find((option) => option === saved) ?? 'all';
  } catch {
    return 'all';
  }
}

export function saveAreaFilter(filter: AreaFilter): void {
  try {
    localStorage.setItem(areaFilterKey, filter);
  } catch {
    // The filter stays usable for this visit when browser storage is unavailable.
  }
}
