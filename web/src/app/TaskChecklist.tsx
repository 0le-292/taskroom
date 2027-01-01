import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';

import { EditableText } from '@/components/EditableText';
import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { ProgressBar } from '@/components/ProgressBar';
import { TaskCheck } from '@/components/TaskCheck';
import { useToggleMotion } from '@/components/motion';
import { t } from '@/i18n/en';
import { ChecklistZiehen } from '@/muster/ChecklistZiehen';
import { useNeu } from '@/muster/schalter';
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

/** Springt aus dem Context sheet zur Checklist in der Task view. */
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
      <LoadError
        className="task-checklist"
        message={t.checklist.loadFailed}
        retry={() => void checklist.refetch()}
      />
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
    <section className="colored-block task-checklist" aria-labelledby={headingId}>
      <header className="checklist-header">
        <h2 id={headingId} ref={heading} tabIndex={-1}>
          {t.checklist.title}
        </h2>
        {items.length > 0 ? (
          <span className="checklist-count">
            {t.checklist.progress(progress.done, progress.total)}
          </span>
        ) : null}
        <ProgressBar progress={progress} numberShown />
      </header>
      <div className="colored-block-card">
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
      </div>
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
  /** After release the item stays in its new slot until the request settles. */
  top: number | null;
}

function ChecklistItems({
  items,
  onRemove,
}: {
  items: ChecklistItem[];
  onRemove: (item: ChecklistItem) => void;
}): React.JSX.Element {
  const neu = useNeu('ziehen');
  const phone = usePhoneLayout();
  const list = useRef<HTMLUListElement>(null);
  const heldRow = useRef<HTMLLIElement>(null);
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

  useLayoutEffect(() => {
    const row = heldRow.current;
    if (!row || drag?.top == null) return;
    row.style.setProperty(
      '--checklist-drag-offset',
      `${drag.top - row.getBoundingClientRect().top}px`,
    );
  }, [drag, items]);

  function startDrag(item: ChecklistItem, pointer: PointerEvent<HTMLButtonElement>): void {
    const rows = list.current;
    const row = pointer.currentTarget.closest('li');
    if (!rows || !row) return;
    const { pointerId, clientY } = pointer;
    const pointerOffset = clientY - row.getBoundingClientRect().top;
    const from = items.indexOf(item);
    const top = rows.getBoundingClientRect().top;
    const middles = Array.from(rows.children, (row) => {
      const box = row.getBoundingClientRect();
      return box.top - top + box.height / 2;
    });
    let current: Drag = { id: item.id, to: from, top: clientY - pointerOffset };
    const show = (next: Drag): void => {
      const previous = current;
      current = next;
      // A newer drag may already own the display.
      setDrag((drag) => (drag === null || drag === previous ? next : drag));
    };
    const clear = (): void => setDrag((drag) => (drag === current ? null : drag));

    listeners.current?.abort();
    const controller = new AbortController();
    listeners.current = controller;
    const { signal } = controller;
    setDrag(current);

    // On the window, because reordering rows would end a pointer capture.
    window.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerId !== pointerId) return;
        const y = event.clientY - rows.getBoundingClientRect().top;
        const to = middles.filter((middle, index) => index !== from && middle < y).length;
        show({ ...current, to, top: event.clientY - pointerOffset });
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      (event) => {
        if (event.pointerId !== pointerId) return;
        controller.abort();
        show({ ...current, top: null });
        void reorderItem(item, current.to).finally(clear);
      },
      { signal },
    );
    const cancel = (): void => {
      controller.abort();
      clear();
    };
    window.addEventListener(
      'pointercancel',
      (event) => {
        if (event.pointerId === pointerId) cancel();
      },
      { signal },
    );
    window.addEventListener('blur', cancel, { signal });
    window.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        cancel();
      },
      { signal },
    );
  }

  if (neu) {
    return (
      <ChecklistZiehen items={items} labelledBy={headingId}>
        {(item) => <ItemContent item={item} onRemove={onRemove} />}
      </ChecklistZiehen>
    );
  }

  return (
    <ul ref={list} className="checklist-items" aria-labelledby={headingId}>
      {shown.map((item, index) => {
        const held = item === dragged && drag?.top != null;
        return (
          <li
            key={item.id}
            ref={held ? heldRow : undefined}
            className="checklist-item"
            data-done={item.done || undefined}
            data-held={held || undefined}
          >
            <div className="checklist-item-content">
              {phone ? null : (
                <button
                  type="button"
                  className="checklist-grip"
                  aria-label={t.checklist.reorder(item.title)}
                  onPointerDown={(event) => {
                    if (event.button === 0) startDrag(item, event);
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
                    if (drag && drag.top !== null) return;
                    const to = index + step;
                    if (to < 0 || to >= items.length) return;
                    // The optimistic query now owns the order, even while a drop is saving.
                    setDrag(null);
                    reorderedByKey.current = event.currentTarget;
                    void reorderItem(item, to);
                  }}
                >
                  <Icon name="gripVertical" />
                </button>
              )}
              <ItemContent item={item} onRemove={onRemove} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function ItemContent({
  item,
  onRemove,
}: {
  item: ChecklistItem;
  onRemove: (item: ChecklistItem) => void;
}): React.JSX.Element {
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <>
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
          if (!saved && !mounted.current) showToast({ kind: 'notSaved' });
          return saved;
        }}
      />
      <button
        type="button"
        className="icon-button checklist-delete"
        aria-label={t.checklist.delete(item.title)}
        onClick={() => onRemove(item)}
      >
        <Icon name="x" />
      </button>
    </>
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

/** Fortschritt der Checklist im Context sheet; die Punkte stehen nie dort. */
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
        <span>{t.checklist.title}</span>
        <ProgressBar progress={progress} numberShown />
        <span className="count">{label}</span>
      </button>
    </section>
  );
}
