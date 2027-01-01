import type { CaptureState } from '@/lib/capture';

import { queryClient } from './queryClient';

// Keep the IDs for retries. A late failure may arrive while another draft is open.
const key = ['capture-draft'] as const;
queryClient.setQueryDefaults(key, { gcTime: Infinity });

export function captureDrafts(): readonly CaptureState[] {
  return queryClient.getQueryData<CaptureState[]>(key) ?? [];
}

export function dropDraft(state: CaptureState): void {
  const drafts = captureDrafts();
  if (!drafts.includes(state)) return;
  if (drafts.length === 1) queryClient.removeQueries({ queryKey: key });
  else
    queryClient.setQueryData(
      key,
      drafts.filter((draft) => draft !== state),
    );
}

export function keepDraft(state: CaptureState): void {
  if (state.draft.text.trim()) queryClient.setQueryData(key, [...captureDrafts(), state]);
}
