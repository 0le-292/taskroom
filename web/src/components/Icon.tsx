/**
 * Linienicons im Stil von Lucide (16 px, Strich 1,5 px; GESTALTUNG.md). Selbst gezeichnet statt
 * einer weiteren Bibliothek; Groesse und Strich kommen aus den Design-Werten (`.icon` in app.css).
 */
const paths = {
  // Taskroom mark from docs/design/app-symbol.svg.
  logo: (
    <g transform="scale(.24)" stroke="none" fill="currentColor">
      <rect y="8" width="100" height="20" rx="6" fill="var(--brand-mark)" />
      <rect y="40" width="100" height="20" rx="6" />
      <rect y="72" width="58" height="20" rx="6" />
    </g>
  ),
  signOut: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5M21 12H9" />
    </>
  ),
  // Lucide settings (ISC).
  settings: (
    <>
      <path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  inbox: (
    <>
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </>
  ),
  folder: (
    <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
  ),
  // Lucide search (ISC).
  search: (
    <>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.35-4.35" />
    </>
  ),
  pencil: <path d="m16 3 5 5M4 20l5-1L21 7a2.1 2.1 0 0 0-5-5L4 14z" />,
  palette: (
    <>
      <path d="M12 3a9 9 0 0 0 0 18h1.5a1.5 1.5 0 0 0 1-2.6 1.5 1.5 0 0 1 1-2.6H18a3 3 0 0 0 3-3 9 9 0 0 0-9-9.8Z" />
      <path d="M7.5 11h.01M10 7.5h.01m4.5 0h.01M17 11h.01" />
    </>
  ),
  circle: <circle cx="12" cy="12" r="8" />,
  circleHalf: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7a5 5 0 0 1 0 10Z" fill="currentColor" stroke="none" />
    </>
  ),
  circleCheck: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="m8.5 12 2.5 2.5 4.5-5" pathLength={1} />
    </>
  ),
  // Lucide list and grip-vertical (ISC).
  list: <path d="M3 6h.01M3 12h.01M3 18h.01M8 6h13M8 12h13M8 18h13" />,
  gripVertical: (
    <>
      <circle cx="9" cy="5" r="1" />
      <circle cx="9" cy="12" r="1" />
      <circle cx="9" cy="19" r="1" />
      <circle cx="15" cy="5" r="1" />
      <circle cx="15" cy="12" r="1" />
      <circle cx="15" cy="19" r="1" />
    </>
  ),
  // Lucide star and undo-2 (ISC).
  star: (
    <path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.68a.53.53 0 0 0 .4.29l5.166.75a.53.53 0 0 1 .294.904l-3.738 3.644a.53.53 0 0 0-.153.469l.883 5.145a.53.53 0 0 1-.77.559l-4.62-2.43a.53.53 0 0 0-.494 0l-4.62 2.43a.53.53 0 0 1-.77-.559l.883-5.145a.53.53 0 0 0-.153-.469L3.355 8.92a.53.53 0 0 1 .294-.904l5.166-.75a.53.53 0 0 0 .4-.29z" />
  ),
  undo2: <path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />,
  // Unit length for the animated stroke (app.css).
  check: <path pathLength={1} d="M20 6 9 17l-5-5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  // Lucide flag (ISC).
  flag: <path d="M4 22V3m0 12s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1" />,
  more: (
    <>
      <circle cx="6" cy="12" r="0.75" />
      <circle cx="12" cy="12" r="0.75" />
      <circle cx="18" cy="12" r="0.75" />
    </>
  ),
  trash: (
    <>
      <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
      <path d="M19 6l-1 14a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1L5 6M10 11v6M14 11v6" />
    </>
  ),
  restore: (
    <>
      <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
    </>
  ),
  chevronLeft: <path d="m15 18-6-6 6-6" />,
  chevronRight: <path d="m9 18 6-6-6-6" />,
  chevronDown: <path d="m6 9 6 6 6-6" />,
  x: <path d="m18 6-12 12M6 6l12 12" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  ban: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M4.929 4.929 19.07 19.071" />
    </>
  ),
  hourglass: (
    <path d="M5 22h14M5 2h14m-2 20v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2" />
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4m8-4v4" />
    </>
  ),
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }): React.JSX.Element {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  );
}
