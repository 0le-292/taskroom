/**
 * Sprachdatei Englisch (String table, GLOSSARY.md). Jeder sichtbare Text der Oberflaeche steht
 * hier; Komponenten enthalten keinen festen Text. Deutsch folgt nach dem MVP als zweite Datei mit
 * denselben Schluesseln.
 */
export const en = {
  appName: 'Taskroom',
  appMenu: {
    open: 'Open app menu',
    signOut: 'Sign out',
  },
  login: {
    title: 'Sign in to Taskroom',
    email: 'Email',
    password: 'Password',
    submit: 'Sign in',
    submitting: 'Signing in…',
    expired: 'Your session has expired. Please sign in again.',
    wrongCredentials: 'Email or password is incorrect.',
    network: "Can't reach Taskroom. Check your connection and try again.",
    server: 'Taskroom is having trouble right now. Please try again in a moment.',
    failed: 'Sign-in failed. Please try again.',
  },
  inbox: {
    title: 'Inbox',
    zero: 'Inbox zero',
    loading: 'Loading…',
    loadFailed: "Couldn't load your tasks.",
    retry: 'Try again',
  },
} as const;

export type Strings = typeof en;

/** Die aktive Sprachdatei. */
export const t: Strings = en;
