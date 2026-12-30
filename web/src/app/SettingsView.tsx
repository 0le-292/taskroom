import { useId, useState, useSyncExternalStore } from 'react';

import { Icon } from '@/components/Icon';
import { ProjectSymbol } from '@/components/ProjectSymbol';
import { TaskCheck } from '@/components/TaskCheck';
import { t } from '@/i18n/en';

import { accentColors, chooseAccentColor, readAccentColor } from './accentColor';
import { appearances, chooseAppearance, readAppearance } from './appearance';
import {
  animationStrengths,
  chooseAnimationStrength,
  readAnimationStrength,
} from './animationStrength';
import { colorStrengths, chooseColorStrength, readColorStrength } from './colorStrength';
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
  const reduced = useSyncExternalStore(
    subscribeToReducedMotion,
    () => window.matchMedia(reducedMotion).matches,
  );

  return (
    <ToolView title={t.settings.title}>
      <p className="settings-device">{t.settings.device}</p>
      <Setting
        title={t.settings.colorStrength}
        hint={t.settings.strengthHint}
        values={colorStrengths}
        labels={t.settings.strengths}
        read={readColorStrength}
        choose={chooseColorStrength}
      >
        <div className="setting-examples" aria-hidden="true">
          {t.settings.examples.map(({ title, project }, index) => (
            <div
              key={project}
              className="task-row"
              data-project-color={index === 0 ? 'blue' : 'rose'}
            >
              <span className="task-check">
                <TaskCheck done={false} />
              </span>
              <span className="task-row-content">
                <span className="task-row-title">{title}</span>
                <span className="task-row-project">
                  <ProjectSymbol symbol="" />
                  {project}
                </span>
              </span>
              {index === 0 ? (
                <span className="task-row-date" data-due="today">
                  {t.task.today}
                </span>
              ) : null}
              <Icon name="star" />
            </div>
          ))}
        </div>
      </Setting>
      <Setting
        title={t.settings.appearance}
        values={appearances}
        labels={t.settings.appearances}
        read={readAppearance}
        choose={chooseAppearance}
      />
      <Setting
        title={t.settings.accentColor}
        values={accentColors}
        labels={t.settings.accentColors}
        read={readAccentColor}
        choose={chooseAccentColor}
      />
      <Setting
        className="column-style-setting"
        title={t.settings.columnStyle}
        values={columnStyles}
        labels={t.settings.columnStyles}
        read={readColumnStyle}
        choose={chooseColumnStyle}
      />
      <Setting
        title={t.settings.animationStrength}
        values={animationStrengths}
        labels={t.settings.strengths}
        read={readAnimationStrength}
        choose={chooseAnimationStrength}
      >
        {reduced ? <p>{t.settings.reducedMotion}</p> : null}
      </Setting>
    </ToolView>
  );
}

function Setting<T extends string>({
  title,
  hint,
  values,
  labels,
  read,
  choose,
  children,
  className = '',
}: {
  title: string;
  hint?: string;
  values: readonly T[];
  labels: Record<T, string>;
  read: () => T;
  choose: (value: T) => void;
  children?: React.ReactNode;
  className?: string;
}): React.JSX.Element {
  const [chosen, setChosen] = useState(read);
  const labelId = useId();
  return (
    <div className={`setting ${className}`} role="group" aria-labelledby={labelId}>
      <h2 id={labelId}>{title}</h2>
      {hint ? <p>{hint}</p> : null}
      <div className="setting-choices">
        {values.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === chosen}
            onClick={() => {
              choose(value);
              setChosen(value);
            }}
          >
            {labels[value]}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
