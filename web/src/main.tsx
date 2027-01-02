import './styles/tokens.css';
import './styles/app.css';
import './styles/boards.css';
import './styles/timeline.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { applyAppearance } from './app/appearance';
import { applyAccentColor } from './app/accentColor';
import { applyColorStrength } from './app/colorStrength';
import { applyAnimationStrength } from './app/animationStrength';
import { applyColumnStyle } from './app/columnStyle';
import { installIphoneApp } from './app/iphoneApp';
import { installPressFeedback } from './app/pressFeedback';
import { queryClient } from './app/queryClient';
import { router } from './app/router';
import { bootstrapAuth, watchAuthStore } from './lib/auth';
import { renewSession } from './lib/renewal';

// Start: der Sitzungszustand steht nach dem synchronen Teil fest; die Erneuerung der Anmeldung
// laeuft im Hintergrund weiter und darf an einem Netzfehler scheitern, ohne abzumelden.
void bootstrapAuth();
watchAuthStore();

applyAppearance();
applyAccentColor();
applyColorStrength();
applyAnimationStrength();
applyColumnStyle();
installPressFeedback();

/** Erst die Anmeldung erneuern, dann die Daten aktualisieren. */
function refresh(): void {
  void renewSession().then((active) => {
    if (active) {
      void queryClient.invalidateQueries();
    }
  });
}

// Rueckkehr in die App (auch am iPhone aus dem Hintergrund).
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    refresh();
  }
});

installIphoneApp({
  refresh,
  openTask: (id) => void router.navigate({ to: '/tasks/$taskId', params: { taskId: id } }),
  openTeps: () => void router.navigate({ to: '/teps' }),
});

const root = document.getElementById('root');
if (root === null) {
  throw new Error('index.html is missing #root');
}

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
