import { useId, useState, type Ref } from 'react';
import { Icon } from '@/components/Icon';
import { Menu } from '@/components/Menu';
import { t } from '@/i18n/en';
import { maxShowInInbox, parseShowInInbox, repeatPatch, type Repeat } from '@/lib/repeat';
import type { Task } from '@/lib/tasks';
import { saveRepeat } from './taskCommands';

export type RepeatSetting = 'field' | 'show';
export type OpenRepeat = (setting: RepeatSetting, trigger: HTMLButtonElement) => void;

function leadLabel(days: number) {
  return days === 0 ? t.repeat.onDue : days === 7 ? t.repeat.week : t.repeat.days(days);
}

export function RepeatRow({
  task,
  setting,
  onOpen,
}: {
  task: Task;
  setting: RepeatSetting;
  onOpen: OpenRepeat | undefined;
}) {
  const [busy, setBusy] = useState(false);
  const id = useId();
  const label = t.repeat[setting];
  const content = (
    <>
      <span>{label}</span>
      <span id={id} className="due-date-value">
        {setting === 'field' ? t.repeat[task.repeat] : leadLabel(task.show_in_inbox)}
      </span>
      <Icon name="chevronDown" />
    </>
  );
  if (onOpen)
    return (
      <button
        type="button"
        className="menu-item due-date-trigger"
        aria-haspopup="dialog"
        aria-label={label}
        aria-describedby={id}
        onClick={(event) => onOpen(setting, event.currentTarget)}
      >
        {content}
      </button>
    );
  return (
    <Menu
      align="end"
      panelRole="region"
      preventDismiss={busy}
      triggerClassName="menu-item due-date-trigger"
      triggerLabel={label}
      triggerDescriptionId={id}
      trigger={content}
    >
      {(close) => (
        <RepeatChoices
          task={task}
          setting={setting}
          busy={busy}
          onBusyChange={setBusy}
          onSaved={() => close(true)}
        />
      )}
    </Menu>
  );
}

const presets = [0, 3, 7];
const frequencies: Repeat[] = ['', 'monthly', 'yearly'];

export function RepeatChoices({
  task,
  setting,
  busy,
  onBusyChange,
  onSaved,
  firstChoiceRef,
}: {
  task: Task;
  setting: RepeatSetting;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onSaved: () => void;
  firstChoiceRef?: Ref<HTMLButtonElement>;
}) {
  const custom = !presets.includes(task.show_in_inbox);
  const [editing, setEditing] = useState(custom);
  const [text, setText] = useState(custom ? String(task.show_in_inbox) : '');
  const [invalid, setInvalid] = useState(false);
  const [failed, setFailed] = useState(false);
  const hint = useId();
  const repeat = task.repeat;
  async function save(value: number | Repeat) {
    onBusyChange(true);
    setFailed(false);
    const saved = await saveRepeat(
      task.id,
      typeof value === 'number' ? { show_in_inbox: value } : repeatPatch(task, value),
    );
    onBusyChange(false);
    if (saved) onSaved();
    else setFailed(true);
  }
  const choices = setting === 'field' ? frequencies : presets;
  return (
    <>
      {choices.map((value, index) => {
        const selected =
          typeof value === 'number' ? task.show_in_inbox === value : repeat === value;
        return (
          <button
            key={value}
            ref={index === 0 ? firstChoiceRef : undefined}
            type="button"
            className="menu-item due-date-option"
            aria-current={selected || undefined}
            disabled={busy}
            onClick={() => void save(value)}
          >
            {typeof value === 'number' ? leadLabel(value) : t.repeat[value]}
            {selected ? <Icon name="check" /> : null}
          </button>
        );
      })}
      {setting === 'show' && repeat ? (
        <>
          <button
            type="button"
            className="menu-item due-date-option"
            aria-expanded={editing}
            aria-current={custom || undefined}
            disabled={busy}
            onClick={() => setEditing(!editing)}
          >
            {t.repeat.custom}
            {custom ? <Icon name="check" /> : null}
          </button>
          {editing ? (
            <form
              className="due-date-form"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                const days = parseShowInInbox(text, repeat);
                if (days === undefined) setInvalid(true);
                else if (!busy) void save(days);
              }}
            >
              <input
                className="input"
                type="text"
                inputMode="numeric"
                aria-label={t.repeat.input}
                placeholder={t.repeat.input}
                aria-invalid={invalid}
                aria-describedby={invalid ? hint : undefined}
                value={text}
                disabled={busy}
                onChange={(event) => {
                  setText(event.target.value);
                  setInvalid(false);
                }}
              />
              {invalid ? (
                <p id={hint} className="move-note" role="alert">
                  {t.repeat.invalid(maxShowInInbox(repeat))}
                </p>
              ) : null}
              <button type="submit" className="button button-secondary" disabled={busy}>
                {t.dueDate.save}
              </button>
            </form>
          ) : null}
        </>
      ) : null}
      {failed ? (
        <p className="move-note" role="alert">
          {t.toast.notSaved}
        </p>
      ) : null}
    </>
  );
}
