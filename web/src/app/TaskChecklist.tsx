import { skipToken, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';

import { EditableText } from '@/components/EditableText';
import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import { CHECKLIST_TITLE_MAX_LENGTH, checklistProgress, type ChecklistItem } from '@/lib/checklist';
import { formatProgress } from '@/lib/format';

import {
  changeChecklistDraft,
  checkItem,
  checklistDraftKey,
  removeItem,
  renameItem,
  reorderItem,
  submitChecklistDraft,
  type ChecklistDraft,
} from './checklistCommands';
import { showToast } from './toast';
import { useChecklist } from './useChecklist';
import { usePhoneLayout } from './useTaskActions';

const headingId = 'checklist-heading';

/** Springt aus Inspector oder Context sheet zur Checklist in der Task view. */
export function showChecklist(): void {
  const heading = document.getElementById(headingId);
  heading?.scrollIntoView({ block: 'start' });
  heading?.focus({ preventScroll: true });
}

/** Checklist (GLOSSARY.md) in der Task view; ohne Punkte nur der Link „+ Checklist“. */
export function TaskChecklist({ taskId }: { taskId: string }): React.JSX.Element | null {
  const checklist = useChecklist(taskId);
  // The Draft stays in memory while navigating, like the Note.
  const { data: draft } = useQuery<ChecklistDraft>({
    queryKey: checklistDraftKey(taskId),
    queryFn: skipToken,
    gcTime: Infinity,
  });
  const [open, setOpen] = useState(false);
  const [emptied, setEmptied] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const items = checklist.data;

  if (items === undefined) {
    return checklist.isError ? (
      <div className="task-checklist" role="alert">
        <p className="move-note">{t.checklist.loadFailed}</p>
        <button
          type="button"
          className="button button-quiet"
          onClick={() => void checklist.refetch()}
        >
          {t.inbox.retry}
        </button>
      </div>
    ) : null;
  }

  if (items.length === 0 && !open && !draft?.text && !draft?.sending.length) {
    return (
      <AddChecklistLink
        catchFocus={emptied}
        onOpen={() => {
          setEmptied(false);
          setOpen(true);
        }}
      />
    );
  }

  return (
    <section className="task-checklist" aria-labelledby={headingId}>
      <header className="checklist-header">
        <h2 id={headingId} ref={heading} tabIndex={-1}>
          {t.checklist.title}
        </h2>
        {items.length > 0 ? (
          <span className="checklist-count">
            {formatProgress(checklistProgress(items, taskId))}
          </span>
        ) : null}
      </header>
      {items.length > 0 ? (
        <ChecklistItems
          items={items}
          onRemove={(item) => {
            // The row is about to disappear together with the focused button.
            heading.current?.focus({ preventScroll: true });
            setEmptied(items.length === 1);
            void removeItem(item);
          }}
        />
      ) : null}
      <AddChecklistItem
        taskId={taskId}
        draft={draft}
        autoFocus={open}
        onLeaveEmpty={() => setOpen(false)}
      />
    </section>
  );
}

function AddChecklistLink({
  catchFocus,
  onOpen,
}: {
  /** Der letzte Punkt wurde gelöscht; mit ihm ist womöglich das Element im Fokus verschwunden. */
  catchFocus: boolean;
  onOpen: () => void;
}): React.JSX.Element {
  const link = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Someone may already be typing elsewhere by the time the deletion is confirmed.
    if (catchFocus && document.activeElement === document.body) link.current?.focus();
  }, [catchFocus]);

  return (
    <button ref={link} type="button" className="task-note-add" onClick={onOpen}>
      {t.checklist.add}
    </button>
  );
}

interface Drag {
  id: string;
  to: number;
  /** Der Zeiger hält den Punkt noch; danach bleibt die neue Reihenfolge bis zur Antwort stehen. */
  held: boolean;
}

function ChecklistItems({
  items,
  onRemove,
}: {
  items: ChecklistItem[];
  onRemove: (item: ChecklistItem) => void;
}): React.JSX.Element {
  const phone = usePhoneLayout();
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const listeners = useRef<AbortController | null>(null);
  const reorderedByKey = useRef<HTMLElement | null>(null);

  useEffect(() => () => listeners.current?.abort(), []);

  useEffect(() => {
    // Reordering a row in the document takes the focus away from its handle.
    reorderedByKey.current?.focus();
    reorderedByKey.current = null;
  }, [items]);

  const dragged = items.find(({ id }) => id === drag?.id);
  const shown = drag && dragged ? items.filter((item) => item !== dragged) : items;
  if (drag && dragged) shown.splice(drag.to, 0, dragged);

  function startDrag(item: ChecklistItem): void {
    const rows = list.current;
    if (!rows) return;
    const from = items.indexOf(item);
    const top = rows.getBoundingClientRect().top;
    const middles = Array.from(rows.children, (row) => {
      const box = row.getBoundingClientRect();
      return box.top - top + box.height / 2;
    });
    let current: Drag = { id: item.id, to: from, held: true };
    const show = (next: Drag): void => {
      const previous = current;
      current = next;
      // A newer drag may already own the display.
      setDrag((drag) => (drag === null || drag === previous ? next : drag));
    };
    const clear = (): void => setDrag((drag) => (drag === current ? null : drag));

    listeners.current?.abort();
    listeners.current = new AbortController();
    const { signal } = listeners.current;
    const stop = (): void => listeners.current?.abort();
    setDrag(current);

    // On the window, because reordering rows would end a pointer capture.
    window.addEventListener(
      'pointermove',
      (event) => {
        const y = event.clientY - rows.getBoundingClientRect().top;
        const to = middles.filter((middle, index) => index !== from && middle < y).length;
        if (to !== current.to) show({ ...current, to });
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      () => {
        stop();
        show({ ...current, held: false });
        void reorderItem(item, current.to).finally(clear);
      },
      { signal },
    );
    const cancel = (): void => {
      stop();
      clear();
    };
    window.addEventListener('pointercancel', cancel, { signal });
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape') cancel();
      },
      { signal },
    );
  }

  return (
    <ul ref={list} className="checklist-items" aria-labelledby={headingId}>
      {shown.map((item, index) => (
        <li
          key={item.id}
          className="checklist-item"
          data-done={item.done || undefined}
          data-held={drag?.held === true && item === dragged ? true : undefined}
        >
          {phone ? null : (
            <button
              type="button"
              className="checklist-grip"
              aria-label={t.checklist.reorder(item.title)}
              onPointerDown={(event) => {
                if (event.button === 0) startDrag(item);
              }}
              onMouseDown={(event) => {
                // Dragging must not select text, but still has to end editing elsewhere.
                event.preventDefault();
                event.currentTarget.focus();
              }}
              onKeyDown={(event) => {
                const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
                if (step === undefined) return;
                event.preventDefault();
                const to = index + step;
                if (to < 0 || to >= items.length) return;
                reorderedByKey.current = event.currentTarget;
                void reorderItem(item, to);
              }}
            >
              <Icon name="gripVertical" />
            </button>
          )}
          <button
            type="button"
            role="checkbox"
            className="task-check"
            aria-checked={item.done}
            aria-label={item.title}
            onClick={() => void checkItem(item, !item.done)}
          >
            <Icon name={item.done ? 'circleCheck' : 'circle'} />
          </button>
          <EditableText
            id={item.id}
            text={item.title}
            label={t.checklist.rename(item.title)}
            maxLength={CHECKLIST_TITLE_MAX_LENGTH}
            className="checklist-title"
            containerClassName="checklist-title-container"
            onRename={async (_, title) => {
              const saved = await renameItem(item, title);
              // After leaving the Task there is no field left to keep the text and the message.
              if (!saved && list.current === null) showToast({ kind: 'notSaved' });
              return saved;
            }}
          />
          <button
            type="button"
            className="icon-button checklist-delete"
            aria-label={t.checklist.delete(item.title)}
            onClick={() => onRemove(item)}
          >
            <Icon name="trash" />
          </button>
        </li>
      ))}
    </ul>
  );
}

function AddChecklistItem({
  taskId,
  draft,
  autoFocus,
  onLeaveEmpty,
}: {
  taskId: string;
  draft: ChecklistDraft | undefined;
  autoFocus: boolean;
  onLeaveEmpty: () => void;
}): React.JSX.Element {
  // The controlled field needs synchronous updates, even when cache notifications are batched.
  const [input, setInput] = useState<string | null>(null);
  const [returned, setReturned] = useState(draft?.returned);
  if (draft?.returned !== returned) {
    // A failed item came back, possibly submitted before the Task was left and opened again.
    setReturned(draft?.returned);
    setInput(null);
  }
  const field = useRef<HTMLInputElement>(null);
  const mounted = useRef(false);
  const errorId = useId();
  const text = input ?? draft?.text ?? '';
  const empty = text.trim() === '';
  const tooLong = Array.from(text.trim()).length > CHECKLIST_TITLE_MAX_LENGTH;
  const error = tooLong
    ? t.checklist.tooLong(CHECKLIST_TITLE_MAX_LENGTH)
    : draft?.failed
      ? t.toast.notSaved
      : undefined;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  function changeText(value: string): void {
    setInput(value);
    changeChecklistDraft(taskId, value);
  }

  async function submit(): Promise<void> {
    // Not back to the Draft: it arrives here with a delay and still holds the submitted text.
    setInput('');
    if (await submitChecklistDraft(taskId)) return;
    // Without the field there is no place left for its own message.
    if (!mounted.current) showToast({ kind: 'notSaved' });
  }

  return (
    <form
      className="checklist-add"
      onSubmit={(event) => {
        event.preventDefault();
        field.current?.focus();
        if (!empty && !tooLong) void submit();
      }}
      onBlur={(event) => {
        if (!empty || event.currentTarget.contains(event.relatedTarget)) return;
        changeText('');
        onLeaveEmpty();
      }}
    >
      <div className="checklist-add-field">
        <input
          ref={field}
          className="input"
          aria-label={t.checklist.addItem}
          aria-describedby={error ? errorId : undefined}
          aria-invalid={tooLong || undefined}
          placeholder={t.checklist.addItem}
          maxLength={CHECKLIST_TITLE_MAX_LENGTH}
          enterKeyHint="enter"
          autoComplete="off"
          autoFocus={autoFocus}
          value={text}
          onChange={(event) => changeText(event.target.value)}
        />
        <button
          type="submit"
          className="button button-secondary"
          aria-label={t.checklist.addItem}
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

/** Fortschritt der Checklist im Inspector und im Context sheet; die Punkte stehen nie dort. */
export function TaskChecklistProgress({
  taskId,
  onShow,
}: {
  taskId: string;
  onShow: () => void;
}): React.JSX.Element | null {
  const { data: items = [] } = useChecklist(taskId);
  if (items.length === 0) return null;
  const progress = checklistProgress(items, taskId);
  const label = formatProgress(progress);

  return (
    <section className="checklist-progress">
      <button
        type="button"
        className="menu-item"
        aria-label={t.checklist.show(label)}
        onClick={onShow}
      >
        <Icon name="list" />
        <span className="section-heading-label">{t.checklist.title}</span>
        <span className="count">{label}</span>
        <Icon name="chevronRight" />
        <span className="checklist-progress-track">
          <span style={{ width: `${(progress.done / progress.total) * 100}%` }} />
        </span>
      </button>
    </section>
  );
}
