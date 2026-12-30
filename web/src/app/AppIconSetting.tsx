import { useEffect, useState, useSyncExternalStore } from 'react';

import linesBlue from '@/assets/app-icon-lines-blue.svg';
import lines from '@/assets/app-icon-lines.svg';
import tShapeBlue from '@/assets/app-icon-t-blue.svg';
import tShape from '@/assets/app-icon-t.svg';
import { t } from '@/i18n/en';

import { readAccentColor, subscribeToAccentColor, type AccentColor } from './accentColor';
import { appIcons, chooseAppIcon, readAppIcon, type AppIcon } from './appIcon';
import { ChoiceSetting } from './ChoiceSetting';
import { showToast } from './toast';

const pictures: Record<AccentColor, Record<AppIcon, string>> = {
  rust: { lines, t: tShape },
  blue: { lines: linesBlue, t: tShapeBlue },
};

/** App icon in den Settings. Erscheint nur, wenn die iPhone-App ein Symbol meldet. */
export function AppIconSetting(): React.JSX.Element | null {
  const [icon, setIcon] = useState<AppIcon>();
  const accent = useSyncExternalStore(subscribeToAccentColor, readAccentColor);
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
      pictures={pictures[accent]}
      chosen={icon}
      onChoose={choose}
    />
  );
}
