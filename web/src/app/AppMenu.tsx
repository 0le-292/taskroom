import { useNavigate } from '@tanstack/react-router';

import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { logout } from '@/lib/auth';

/**
 * The App menu opens from the Taskroom name.
 */
export function AppMenu(): React.JSX.Element {
  const navigate = useNavigate();

  return (
    <Menu
      className="app-menu"
      triggerClassName="brand"
      triggerLabel={t.appMenu.open}
      trigger={
        <>
          <Icon name="logo" />
          <span className="brand-name">{t.appName}</span>
        </>
      }
    >
      {(close) => (
        <>
          <MenuItem
            icon={<Icon name="circleCheck" />}
            label={t.allDone.title}
            onSelect={() => {
              close();
              void navigate({ to: '/all-done' });
            }}
          />
          <MenuItem
            icon={<Icon name="trash" />}
            label={t.appMenu.trash}
            onSelect={() => {
              close();
              void navigate({ to: '/trash' });
            }}
          />
          <MenuItem icon={<Icon name="signOut" />} label={t.appMenu.signOut} onSelect={logout} />
        </>
      )}
    </Menu>
  );
}
