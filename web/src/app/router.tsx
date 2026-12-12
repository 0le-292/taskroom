import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router';
import { useEffect } from 'react';

import { AppShell } from './AppShell';
import { LoginPage } from './LoginPage';
import { queryClient } from './queryClient';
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
  path: '/',
  component: AppShell,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([loginRoute, appRoute]),
});

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router;
  }
}
