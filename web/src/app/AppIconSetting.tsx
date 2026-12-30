import { useEffect, useState } from 'react';

import lines from '@/assets/app-icon-lines.svg';
import tShape from '@/assets/app-icon-t.svg';
import { t } from '@/i18n/en';

import { appIcons, chooseAppIcon, readAppIcon, type AppIcon } from './appIcon';
import { ChoiceSetting } from './ChoiceSetting';
import { showToast } from './toast';

const pictures: Record<AppIcon, string> = { lines, t: tShape };

/** App icon in den Settings. Erscheint nur, wenn die iPhone-App ein Symbol meldet. */
export function AppIconSetting(): React.JSX.Element | null {
  const [icon, setIcon] = useState<AppIcon>();
  useEffect(() => {
    let left = false;
    void readAppIcon().then((current) => {
      if (!left) setIcon(current);
    });
    return () => {
      left = true;
    };
  }, []);

  if (icon === undefined) return null;

  function choose(wish: AppIcon): void {
    if (wish === icon) return;
    chooseAppIcon(wish).then(setIcon, () => showToast({ kind: 'appIconNotChanged' }));
  }

  return (
    <ChoiceSetting
      title={t.settings.appIcon}
      values={appIcons}
      labels={t.settings.appIcons}
      pictures={pictures}
      chosen={icon}
      onChoose={choose}
    />
  );
}
