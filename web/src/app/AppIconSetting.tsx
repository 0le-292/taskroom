import { useEffect, useState, useSyncExternalStore } from 'react';

import linesBlueDark from '@/assets/app-icon-lines-blue-dark.svg';
import linesBlue from '@/assets/app-icon-lines-blue.svg';
import linesDark from '@/assets/app-icon-lines-dark.svg';
import lines from '@/assets/app-icon-lines.svg';
import tShapeBlueDark from '@/assets/app-icon-t-blue-dark.svg';
import tShapeBlue from '@/assets/app-icon-t-blue.svg';
import tShapeDark from '@/assets/app-icon-t-dark.svg';
import tShape from '@/assets/app-icon-t.svg';
import { t } from '@/i18n/en';

import { readAccentColor, subscribeToAccentColor, type AccentColor } from './accentColor';
import {
  appIconAppearances,
  appIcons,
  chooseAppIcon,
  chooseAppIconAppearance,
  readAppIcon,
  readAppIconAppearance,
  type AppIcon,
  type AppIconAppearance,
} from './appIcon';
import { ChoiceSetting } from './ChoiceSetting';
import { showToast } from './toast';

const pictures: Record<AppIconAppearance, Record<AccentColor, Record<AppIcon, string>>> = {
  automatic: {
    rust: { lines, t: tShape },
    blue: { lines: linesBlue, t: tShapeBlue },
  },
  dark: {
    rust: { lines: linesDark, t: tShapeDark },
    blue: { lines: linesBlueDark, t: tShapeBlueDark },
  },
};

/** App icon in den Settings. Erscheint nur, wenn die iPhone-App ein Symbol meldet, ebenso dessen Darstellung. */
export function AppIconSetting(): React.JSX.Element | null {
  const [icon, chooseIcon] = useShellChoice(readAppIcon, chooseAppIcon);
  const [appearance, chooseAppearance] = useShellChoice(
    readAppIconAppearance,
    chooseAppIconAppearance,
  );
  const accent = useSyncExternalStore(subscribeToAccentColor, readAccentColor);

  if (icon === undefined) return null;

  return (
    <>
      <ChoiceSetting
        title={t.settings.appIcon}
        values={appIcons}
        labels={t.settings.appIcons}
        pictures={pictures[appearance ?? 'automatic'][accent]}
        chosen={icon}
        onChoose={chooseIcon}
      />
      {appearance === undefined ? null : (
        <ChoiceSetting
          title={t.settings.appIconAppearance}
          values={appIconAppearances}
          labels={t.settings.appIconAppearances}
          chosen={appearance}
          onChoose={chooseAppearance}
        />
      )}
    </>
  );
}

/** Eine Wahl, die iOS sich merkt: Es gilt immer die Antwort der iPhone-App, nie der Wunsch. */
function useShellChoice<T extends string>(
  read: () => Promise<T | undefined>,
  choose: (wish: T) => Promise<T | undefined>,
): [T | undefined, (wish: T) => void] {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let left = false;
    void read().then((current) => {
      if (!left) setValue(current);
    });
    return () => {
      left = true;
    };
  }, [read]);

  return [
    value,
    (wish) => {
      if (wish === value) return;
      choose(wish).then(setValue, () => showToast({ kind: 'appIconNotChanged' }));
    },
  ];
}
