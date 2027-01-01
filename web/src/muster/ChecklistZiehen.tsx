/** WEGWERF-MUSTER. Versuch 2, Checklist: dieselbe Zeile wie heute, gezogen wird mit @dnd-kit/react. */
import { Feedback } from '@dnd-kit/dom';
import { DragDropProvider } from '@dnd-kit/react';
import { isSortable, useSortable } from '@dnd-kit/react/sortable';
import { useState, type ReactNode } from 'react';

import { reorderItem } from '@/app/checklistCommands';
import { usePhoneLayout } from '@/app/useTaskActions';
import { Icon } from '@/components/Icon';
import { t } from '@/i18n/en';
import type { ChecklistItem } from '@/lib/checklist';

import { ansagen, fokusZurueck, naechstenKlickSchlucken, sensoren } from './ziehen';

export function ChecklistZiehen({
  items,
  labelledBy,
  children,
}: {
  items: ChecklistItem[];
  labelledBy: string;
  /** Kästchen, Text und Löschen, unverändert aus der App. */
  children: (item: ChecklistItem) => ReactNode;
}): React.JSX.Element {
  const phone = usePhoneLayout();
  /** Nach dem Loslassen gilt die neue Reihenfolge, bis das Speichern sie bestätigt hat. */
  const [wartend, setWartend] = useState<string[]>();
  const gezeigt = wartend
    ? [...items].sort((a, b) => wartend.indexOf(a.id) - wartend.indexOf(b.id))
    : items;

  return (
    <DragDropProvider
      sensors={sensoren(phone)}
      plugins={(vorgabe) => [...vorgabe, ansagen, Feedback.configure({ dropAnimation: null })]}
      onDragEnd={({ operation: { source }, canceled, nativeEvent }) => {
        if (nativeEvent instanceof PointerEvent) naechstenKlickSchlucken();
        if (nativeEvent instanceof KeyboardEvent && source) {
          fokusZurueck(`[data-item="${source.id}"] .checklist-grip`);
        }
        if (canceled || !isSortable(source)) return;
        const { initialIndex, index } = source;
        const item = items.find(({ id }) => id === source.id);
        if (!item || initialIndex === index) return;
        const neu = items.map(({ id }) => id).filter((id) => id !== item.id);
        neu.splice(index, 0, item.id);
        setWartend(neu);
        void reorderItem(item, index).finally(() =>
          setWartend((aktuell) => (aktuell === neu ? undefined : aktuell)),
        );
      }}
    >
      <ul
        key={phone ? 'phone' : 'pc'}
        className="checklist-items ziehbar"
        aria-labelledby={labelledBy}
      >
        {gezeigt.map((item, index) => (
          <Zeile key={item.id} item={item} index={index} phone={phone}>
            {children(item)}
          </Zeile>
        ))}
      </ul>
    </DragDropProvider>
  );
}

function Zeile({
  item,
  index,
  phone,
  children,
}: {
  item: ChecklistItem;
  index: number;
  phone: boolean;
  children: ReactNode;
}): React.JSX.Element {
  const { ref, handleRef } = useSortable({
    id: item.id,
    index,
    data: { name: item.title },
  });
  return (
    <li ref={ref} data-item={item.id} className="checklist-item" data-done={item.done || undefined}>
      <div className="checklist-item-content">
        {phone ? null : (
          <button
            ref={handleRef}
            type="button"
            className="checklist-grip"
            aria-label={t.checklist.reorder(item.title)}
          >
            <Icon name="gripVertical" />
          </button>
        )}
        {children}
      </div>
    </li>
  );
}
