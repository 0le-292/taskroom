import { useSyncExternalStore } from 'react';

import { getAuthSession, subscribeAuth } from '@/lib/auth';
import type { AuthSessionState } from '@/lib/authSession';

/** Der aktuelle Sitzungszustand als React-Wert. */
export function useAuthSession(): AuthSessionState {
  return useSyncExternalStore(subscribeAuth, getAuthSession);
}
