import { getAuthSession, refreshBeforeRefetch, refreshOnce } from './auth';
import { pb } from './pb';

/**
 * Verlaengert die Anmeldung beim Start und bei der Rueckkehr in die App (Spec M1, User Story 2).
 *
 * Anders als `refreshBeforeRefetch` aus Life OS erneuert diese Funktion **immer**, nicht erst kurz
 * vor dem Ablauf: Die Anmeldung gilt 14 Tage ab der letzten Erneuerung. Wer die App mindestens
 * alle 14 Tage oeffnet, bleibt so angemeldet.
 *
 * Liefert `true`, solange die Sitzung besteht. Ein Netz- oder Serverfehler laesst sie bestehen
 * (Fehlerklassen aus `errors.ts`); nur eine 401 beendet sie.
 */
export async function renewSession(): Promise<boolean> {
  if (getAuthSession().phase !== 'authenticated') {
    return false;
  }
  if (!pb.authStore.token || !pb.authStore.isValid) {
    // Bereits abgelaufen: die Schranke aus Life OS meldet mit Hinweis ab.
    return refreshBeforeRefetch();
  }
  try {
    return await refreshOnce();
  } catch {
    return true;
  }
}
