/** WEGWERF-MUSTER (Branch muster/libraries), nicht mergen. Startet die echte App mit erfundenen Daten. */
import './server';
import '@/styles/tokens.css';
import '@/styles/app.css';
import '@/styles/boards.css';
import './muster.css';
import './leiste.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, RouterProvider } from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { applyAccentColor } from '@/app/accentColor';
import { applyAnimationStrength } from '@/app/animationStrength';
import { applyAppearance } from '@/app/appearance';
import { applyColorStrength } from '@/app/colorStrength';
import { applyColumnStyle } from '@/app/columnStyle';
import { installPressFeedback } from '@/app/pressFeedback';
import { queryClient } from '@/app/queryClient';
import { router } from '@/app/router';
import { bootstrapAuth } from '@/lib/auth';
import { pb } from '@/lib/pb';

import { Leiste } from './Leiste';
import { setzeNeu } from './schalter';
import { daten, nutzer, token } from './server';

setzeNeu('sheets', true);
setzeNeu('ziehen', true);
setzeNeu('meldungen', true);

pb.authStore.save(token, nutzer);
void bootstrapAuth();

applyAppearance();
applyAccentColor();
applyColorStrength();
applyAnimationStrength();
applyColumnStyle();
installPressFeedback();

// Die Seite liegt unter einer fremden Adresse; die Wege durch die App bleiben deshalb im Speicher.
router.update({ ...router.options, history: createMemoryHistory({ initialEntries: ['/'] }) });

const leiste = document.getElementById('leiste');
const root = document.getElementById('root');
if (!leiste || !root) throw new Error('muster.html ist unvollständig');

const umgeben = (inhalt: React.JSX.Element): React.JSX.Element => (
  <StrictMode>
    <QueryClientProvider client={queryClient}>{inhalt}</QueryClientProvider>
  </StrictMode>
);
createRoot(leiste).render(umgeben(<Leiste />));
createRoot(root).render(umgeben(<RouterProvider router={router} />));

// Nur für die automatische Prüfung: eine Änderung „von einem anderen Gerät“ nachstellen.
Object.assign(window, {
  muster: { daten: () => daten, neuLesen: () => queryClient.invalidateQueries() },
});
