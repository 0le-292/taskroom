import { ClientResponseError } from 'pocketbase';
import { useId, useState, type FormEvent } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { getPendingReason, login } from '@/lib/auth';
import { classifyError } from '@/lib/errors';

type LoginError = 'wrongCredentials' | 'network' | 'server' | 'failed';

function loginErrorOf(error: unknown): LoginError {
  // PocketBase antwortet auf falsche Zugangsdaten mit 400.
  if (error instanceof ClientResponseError && error.status === 400) {
    return 'wrongCredentials';
  }
  const kind = classifyError(error);
  return kind === 'network' || kind === 'server' ? kind : 'failed';
}

/**
 * Anmeldung mit E-Mail und Passwort (Spec M1, User Stories 1 und 3). Keine Registrierung, kein
 * E-Mail-Code. Die Felder tragen die Angaben fuer Passwortmanager.
 */
export function LoginPage(): React.JSX.Element {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LoginError | null>(null);
  // Der Ablaufhinweis gilt fuer den Besuch der Seite, nicht nur bis zum ersten Tastendruck.
  const [expired] = useState(() => getPendingReason() === 'expired');
  const errorId = useId();

  async function onSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (busy) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      // Die Weiterleitung uebernimmt `AuthGate`.
    } catch (caught) {
      setError(loginErrorOf(caught));
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <form
        className="login-card"
        onSubmit={(event) => void onSubmit(event)}
        aria-describedby={error ? errorId : undefined}
      >
        <div className="login-brand">
          <Icon name="logo" />
        </div>
        <h1 className="login-title">{t.login.title}</h1>
        {expired && error === null ? (
          <p className="login-notice" role="status">
            {t.login.expired}
          </p>
        ) : null}
        <label className="field">
          <span className="field-label">{t.login.email}</span>
          <input
            className="input"
            type="email"
            name="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="field">
          <span className="field-label">{t.login.password}</span>
          <input
            className="input"
            type="password"
            name="password"
            autoComplete="current-password"
            aria-invalid={error === 'wrongCredentials' || undefined}
            aria-describedby={error === 'wrongCredentials' ? errorId : undefined}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error !== null ? (
          <p id={errorId} className="login-error" role="alert">
            {t.login[error]}
          </p>
        ) : null}
        <button className="button button-primary" type="submit" disabled={busy}>
          {busy ? t.login.submitting : t.login.submit}
        </button>
      </form>
    </main>
  );
}
