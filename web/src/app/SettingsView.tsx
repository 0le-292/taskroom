import { useId, useState, useSyncExternalStore } from 'react';

import { t } from '@/i18n/en';

import {
  animationStrengths,
  chooseAnimationStrength,
  readAnimationStrength,
} from './animationStrength';
import { chooseColumnStyle, columnStyles, readColumnStyle } from './columnStyle';
import { ToolView } from './ToolView';

const reducedMotion = '(prefers-reduced-motion: reduce)';

function subscribeToReducedMotion(onChange: () => void): () => void {
  const media = window.matchMedia(reducedMotion);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/** Settings (GLOSSARY.md). Eine Wahl wirkt sofort, ohne Speichern. */
export function SettingsView(): React.JSX.Element {
  const [chosen, setChosen] = useState(readAnimationStrength);
  const labelId = useId();
  const reduced = useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(reducedMotion).matches,
  );

  return (
    <ToolView title={t.settings.title}>
      <div className="setting" role="group" aria-labelledby={labelId}>
        <h2 id={labelId}>{t.settings.animationStrength}</h2>
        <div className="setting-choices">
          {animationStrengths.map((strength) => (
            <button
              key={strength}
              type="button"
              aria-pressed={strength === chosen}
              onClick={() => {
                chooseAnimationStrength(strength);
                setChosen(strength);
              }}
            >
              {t.settings.strengths[strength]}
            </button>
          ))}
        </div>
        {reduced ? <p>{t.settings.reducedMotion}</p> : null}
      </div>
      <ColumnStyleSetting />
    </ToolView>
  );
}

function ColumnStyleSetting(): React.JSX.Element {
  const [chosen, setChosen] = useState(readColumnStyle);
  const labelId = useId();
  return (
    <div className="setting column-style-setting" role="group" aria-labelledby={labelId}>
      <h2 id={labelId}>{t.settings.columnStyle}</h2>
      <div className="setting-choices">
        {columnStyles.map((style) => (
          <button
            key={style}
            type="button"
            aria-pressed={style === chosen}
            onClick={() => {
              chooseColumnStyle(style);
              setChosen(style);
            }}
          >
            {t.settings.columnStyles[style]}
          </button>
        ))}
      </div>
    </div>
  );
}
