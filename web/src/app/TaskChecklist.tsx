import { useEffect, useRef, useState } from 'react';

import { EditableText } from '@/components/EditableText';
import { Icon } from '@/components/Icon';
import { ProgressBar } from '@/components/ProgressBar';
import { TaskCheck } from '@/components/TaskCheck';
import { useToggleMotion } from '@/components/motion';
import { t } from '@/i18n/en';
import { CHECKLIST_TITLE_MAX_LENGTH, checklistProgress, type ChecklistItem } from '@/lib/checklist';

import { AddField, useAddDraft } from './AddField';
import {
  checkItem,
  checklistDraftKey,
  checklistTarget,
  removeItem,
  renameItem,
  reorderItem,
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
  const draft = useAddDraft(checklistDraftKey(taskId));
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

  const progress = checklistProgress(items, taskId);
  return (
    <section className="task-checklist" aria-labelledby={headingId}>
      <header className="checklist-header">
        <h2 id={headingId} ref={heading} tabIndex={-1}>
          {t.checklist.title}
        </h2>
        {items.length > 0 ? (
          <span className="checklist-count">
            {t.checklist.progress(progress.done, progress.total)}
          </span>
        ) : null}
      </header>
      <ProgressBar progress={progress} numberShown />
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
      <AddField
        target={checklistTarget(taskId)}
        label={t.checklist.addItem}
        maxLength={CHECKLIST_TITLE_MAX_LENGTH}
        tooLongText={t.checklist.tooLong}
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
          <CheckButton item={item} />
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

function CheckButton({ item }: { item: ChecklistItem }): React.JSX.Element {
  const button = useRef<HTMLButtonElement>(null);
  const expectMotion = useToggleMotion(button, item.done, { on: 'ticked', off: 'unticked' });
  return (
    <button
      ref={button}
      type="button"
      role="checkbox"
      className="task-check"
      aria-checked={item.done}
      aria-label={item.title}
      onClick={() => {
        expectMotion();
        void checkItem(item, !item.done);
      }}
    >
      <TaskCheck done={item.done} />
    </button>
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
  const label = t.checklist.progress(progress.done, progress.total);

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
        <ProgressBar progress={progress} numberShown />
      </button>
    </section>
  );
}
