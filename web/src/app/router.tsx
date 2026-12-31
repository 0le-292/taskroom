import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router';
import { useEffect } from 'react';

import { AppShell, EmptyView } from './AppShell';
import { LoginPage } from './LoginPage';
import { ProjectsView, ProjectView } from './ProjectsView';
import { queryClient } from './queryClient';
import { SettingsView } from './SettingsView';
import { AllDoneView, TrashView } from './TaskHistoryView';
import { TaskView } from './TaskView';
import { TepsView } from './TepsView';
import { useAuthSession } from './useAuthSession';

export const LOGIN_PATH = '/login';

/**
 * Leitet je nach Sitzung zur Anmeldung oder zur App. Beim Verlassen der Sitzung wird der
 * Abfragespeicher geleert, damit keine Daten der vorigen Sitzung stehen bleiben.
 */
function AuthGate(): React.JSX.Element | null {
  const session = useAuthSession();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const navigate = useNavigate();
  const onLogin = pathname === LOGIN_PATH;

  useEffect(() => {
    if (session.phase === 'anonymous') {
      queryClient.clear();
      if (!onLogin) {
        void navigate({ to: LOGIN_PATH, replace: true });
      }
    } else if (session.phase === 'authenticated' && onLogin) {
      void navigate({ to: '/', replace: true });
    }
  }, [session.phase, onLogin, navigate]);

  if (session.phase === 'bootstrapping') {
    return null;
  }
  if (session.phase === 'anonymous' && !onLogin) {
    return null;
  }
  if (session.phase === 'authenticated' && onLogin) {
    return null;
  }
  return <Outlet />;
}

const rootRoute = createRootRoute({ component: AuthGate });

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: LOGIN_PATH,
  component: LoginPage,
});

const appRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: 'app',
  component: AppShell,
});

const homeRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/',
  component: EmptyView,
});

const taskRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/tasks/$taskId',
  validateSearch: (search: Record<string, unknown>): { fromProject?: string } =>
    typeof search.fromProject === 'string' ? { fromProject: search.fromProject } : {},
  component: TaskView,
});

const trashRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/trash',
  component: TrashView,
});

const allDoneRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/all-done',
  component: AllDoneView,
});

const settingsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/settings',
  component: SettingsView,
});

const tepsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/teps',
  component: TepsView,
});
const projectsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/projects',
  component: ProjectsView,
});

const projectRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/projects/$projectId',
  component: ProjectView,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([
    loginRoute,
    appRoute.addChildren([
      homeRoute,
      taskRoute,
      allDoneRoute,
      trashRoute,
      settingsRoute,
      projectsRoute,
      tepsRoute,
      projectRoute,
    ]),
  ]),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
