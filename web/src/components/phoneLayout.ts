import { useSyncExternalStore } from 'react';

/** Handy-Anordnung unter 900 px (Spec M1, Entscheidungen zur Umsetzung). */
export const phoneQuery = '(max-width: 899px)';

export function isPhoneLayout(): boolean {
  return window.matchMedia?.(phoneQuery).matches ?? false;
}

function subscribeToPhoneLayout(onChange: () => void): () => void {
  if (!window.matchMedia) return () => undefined;
  const media = window.matchMedia(phoneQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribeToPhoneLayout, isPhoneLayout);
}
