import { useNavigate } from '@tanstack/react-router';
import { useState, useSyncExternalStore } from 'react';

import { ActionSheet } from '@/components/ActionSheet';
import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { t } from '@/i18n/en';
import { logout } from '@/lib/auth';

import { isPhoneLayout, phoneQuery } from './useTaskActions';

const brand = (
  <>
    <Icon name="logo" />
    <span className="brand-name">{t.appName}</span>
  </>
);

function subscribeToPhoneLayout(onChange: () => void): () => void {
  const media = window.matchMedia(phoneQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export function AppMenu(): React.JSX.Element {
  const phone = useSyncExternalStore(subscribeToPhoneLayout, isPhoneLayout);

  return phone ? (
    <PhoneAppMenu />
  ) : (
    <Menu triggerClassName="brand" triggerLabel={t.appMenu.open} trigger={brand}>
      {(close) => <AppMenuEntries close={close} />}
    </Menu>
  );
}

function PhoneAppMenu(): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <>
      <button
        type="button"
        className="brand"
        aria-label={t.appMenu.open}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        {brand}
      </button>
      {open ? (
        <ActionSheet title={t.appMenu.title} testid="app-menu" onClose={close}>
          <div>
            <AppMenuEntries close={close} sheet />
          </div>
        </ActionSheet>
      ) : null}
    </>
  );
}

function AppMenuEntries({
  close,
  sheet = false,
}: {
  close: () => void;
  sheet?: boolean;
}): React.JSX.Element {
  const navigate = useNavigate();

  function goTo(to: '/all-done' | '/trash'): void {
    close();
    void navigate({ to });
  }

  const entries = [
    {
      icon: <Icon name="circleCheck" />,
      label: t.allDone.title,
      onSelect: () => goTo('/all-done'),
    },
    { icon: <Icon name="trash" />, label: t.appMenu.trash, onSelect: () => goTo('/trash') },
    { icon: <Icon name="signOut" />, label: t.appMenu.signOut, onSelect: logout },
  ];

  return (
    <>
      {entries.map(({ icon, label, onSelect }) =>
        sheet ? (
          <button key={label} type="button" className="menu-item" onClick={onSelect}>
            {icon}
            <span>{label}</span>
          </button>
        ) : (
          <MenuItem key={label} icon={icon} label={label} onSelect={onSelect} />
        ),
      )}
    </>
  );
}
