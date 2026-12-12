import { Sidebar } from './Sidebar';

/**
 * Grundaufbau nach dem Anmelden. Am PC: Sidebar links, Task view in der Mitte. Unter 900 px
 * Breite ist die Sidebar der Startbildschirm. Die Task view fuellt sich mit M1.2.
 */
export function AppShell(): React.JSX.Element {
  return (
    <div className="shell">
      <Sidebar />
      <main className="task-view" aria-hidden="true" />
    </div>
  );
}
