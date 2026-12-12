/**
 * Linienicons im Stil von Lucide (16 px, Strich 1,5 px; GESTALTUNG.md). Selbst gezeichnet statt
 * einer weiteren Bibliothek; Groesse und Strich kommen aus den Design-Werten (`.icon` in app.css).
 */
const paths = {
  // Kennung: Fenster mit Liste
  logo: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="3" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  signOut: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <path d="m16 17 5-5-5-5M21 12H9" />
    </>
  ),
  inbox: (
    <>
      <path d="M22 12h-6l-2 3h-4l-2-3H2" />
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    </>
  ),
  circle: <circle cx="12" cy="12" r="8" />,
} as const;

export type IconName = keyof typeof paths;

export function Icon({ name }: { name: IconName }): React.JSX.Element {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  );
}
