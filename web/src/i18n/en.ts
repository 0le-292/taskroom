/**
 * Sprachdatei Englisch (String table, GLOSSARY.md). Jeder sichtbare Text der Oberflaeche steht
 * hier; Komponenten enthalten keinen festen Text. Deutsch folgt nach dem MVP als zweite Datei mit
 * denselben Schluesseln.
 */
export const en = {
  appName: 'Taskroom',
  appMenu: {
    open: 'Open app menu',
    trash: 'Trash',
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
    areaEmpty: 'No tasks in this area',
    loading: 'Loading…',
    loadFailed: "Couldn't load your tasks.",
    projectsLoadFailed: "Couldn't load project details.",
    retry: 'Try again',
  },
  areaFilter: {
    label: 'Area filter',
    options: { all: 'All', work: 'Work', personal: 'Personal', side_projects: 'Side projects' },
  },
  doneList: {
    title: 'Done',
  },
  capture: {
    open: 'New task',
    shortcut: 'N',
    title: 'New task',
    field: 'Title',
    placeholder: 'What needs doing?',
    notSaved: 'Not saved. Try again.',
  },
  task: {
    rename: 'Rename task',
    complete: 'Complete',
    reopen: 'Reopen',
    completeTask: (title: string) => `Complete “${title}”`,
    open: 'Open',
    done: 'Done',
    more: 'More actions',
    delete: 'Delete',
    back: 'Back',
    today: 'Today',
    todayForTask: (title: string) => `Today: “${title}”`,
    inTrash: 'This task is in the trash.',
    notFound: "This task isn't here.",
  },
  inspector: {
    title: 'Context',
  },
  move: {
    title: 'Move',
    assignment: 'Area / Project',
    unassigned: 'No area',
    areaOnly: (area: string) => `${area} only`,
    waiting: 'Waiting',
    snooze: 'Snooze',
    snoozed: 'Snoozed',
    backToInbox: 'Back to inbox',
    until: (date: string) => `until ${date}`,
    tomorrow: 'Tomorrow',
    nextWeek: 'Next week',
    pickDate: 'Pick date',
    datePlaceholder: 'DD.MM.YYYY',
    calendar: 'Open calendar',
    earliestDate: (date: string) => `Choose ${date} or later.`,
    invalidDate: (date: string) => `Enter a valid date from ${date} onward in DD.MM.YYYY format.`,
    dateLoadFailed: "Couldn't check today's date.",
    close: 'Close',
  },
  trash: {
    title: 'Trash',
    empty: 'Trash is empty',
    restore: 'Restore',
    deletedOn: (deleted: string, removed: string) => `Deleted ${deleted} · removed on ${removed}`,
  },
  toast: {
    completed: 'Completed',
    deleted: 'Moved to trash',
    waiting: 'Moved to Waiting',
    snoozed: 'Snoozed',
    undoUnavailable: 'This task has changed. Move could not be undone.',
    undo: 'Undo',
    notSaved: 'Not saved. Check your connection and try again.',
    dismiss: 'Dismiss',
  },
} as const;

export type Strings = typeof en;

/** Die aktive Sprachdatei. */
export const t: Strings = en;
