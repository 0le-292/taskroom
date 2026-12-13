import { QueryCache, QueryClient } from '@tanstack/react-query';

import { classifyError, endsSession, isRetryable } from '@/lib/errors';
import { pb } from '@/lib/pb';

export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error) => {
      // Nur 401 und eine waehrend der Anfrage verlorene Anmeldung beenden die Sitzung. Das Leeren
      // des Auth-Stores meldet `watchAuthStore` als Tokenverlust (mit Ablaufhinweis).
      if (endsSession(classifyError(error))) {
        pb.authStore.clear();
      }
    },
  }),
  defaultOptions: {
    queries: {
      // Aktualisiert wird bei der Rueckkehr in die App erst nach der Erneuerung der Anmeldung
      // (main.tsx), nicht parallel dazu.
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
      retry: (failureCount, error) => failureCount < 2 && isRetryable(classifyError(error)),
    },
  },
});
