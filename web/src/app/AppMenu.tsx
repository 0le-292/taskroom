import { useNavigate } from '@tanstack/react-router';

import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { logout } from '@/lib/auth';

/**
 * App menu (GLOSSARY.md): oeffnet sich ueber die Taskroom-Kennung oben links. In M1: Trash und
 * Sign out; Settings kommen mit der ersten echten Einstellung.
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
