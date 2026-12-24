import { skipToken, useQuery, type QueryKey } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';

import { changeAddDraft, submitAddDraft, type AddDraft, type AddTarget } from './addDraft';
import { showToast } from './toast';

/** The Draft stays in memory while navigating, like the Note. */
export function useAddDraft(draftKey: QueryKey): AddDraft | undefined {
  return useQuery<AddDraft>({ queryKey: draftKey, queryFn: skipToken, gcTime: Infinity }).data;
}

/**
 * Eingabefeld am Ende einer Liste: Add item in der Checklist, Add task in der Project view. Je Liste ein
 * eigener `key`, sonst zeigt das Feld beim Wechsel noch den Text der vorigen.
 */
export function AddField({
  target,
  label,
  maxLength,
  tooLongText,
  autoFocus = false,
  onLeaveEmpty,
}: {
  target: AddTarget;
  label: string;
  maxLength: number;
  tooLongText: (maximum: number) => string;
  autoFocus?: boolean;
  onLeaveEmpty?: () => void;
}): React.JSX.Element {
  const draft = useAddDraft(target.draftKey);
  // The controlled field needs synchronous updates, even when cache notifications are batched.
  const [input, setInput] = useState<string | null>(null);
  const [returned, setReturned] = useState(draft?.returned);
  if (draft?.returned !== returned) {
    // A failed entry came back, possibly submitted before the view was left and opened again.
    setReturned(draft?.returned);
    setInput(null);
  }
  const field = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const errorId = useId();
  const text = input ?? draft?.text ?? '';
  const empty = text.trim() === '';
  const tooLong = Array.from(text.trim()).length > maxLength;
  const error = tooLong ? tooLongText(maxLength) : draft?.failed ? t.toast.notSaved : undefined;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function changeText(value: string): void {
    setInput(value);
    changeAddDraft(target, value);
  }

  async function submit(): Promise<void> {
    // Not back to the Draft: it arrives here with a delay and still holds the submitted text.
    setInput('');
    if (await submitAddDraft(target)) return;
    // Without the field there is no place left for its own message.
    if (!mounted.current) showToast({ kind: 'notSaved' });
  }

  return (
    <form
      className="add-field"
      onSubmit={(event) => {
        event.preventDefault();
        field.current?.focus();
        if (!empty && !tooLong) void submit();
      }}
      onBlur={(event) => {
        if (!empty || event.currentTarget.contains(event.relatedTarget)) return;
        changeText('');
        onLeaveEmpty?.();
      }}
    >
      <div className="add-field-row">
        <input
          ref={field}
          className="input"
          aria-label={label}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={tooLong || undefined}
          placeholder={label}
          maxLength={maxLength}
          enterKeyHint="enter"
          autoComplete="off"
          autoFocus={autoFocus}
          value={text}
          onChange={(event) => changeText(event.target.value)}
        />
        <button
          type="submit"
          className="button button-secondary"
          aria-label={label}
          disabled={empty || tooLong}
        >
          <Icon name="plus" />
        </button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="move-note">
          {error}
        </p>
      ) : null}
    </form>
  );
}
