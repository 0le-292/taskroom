/** WEGWERF-MUSTER. Versuch 2, Board: Ziehen mit @dnd-kit/react, am iPhone auch zwischen den Spalten. */
import { CollisionPriority, CollisionType } from '@dnd-kit/abstract';
import type { CollisionDetector } from '@dnd-kit/collision';
import { Feedback, type Droppable } from '@dnd-kit/dom';
import { DragDropProvider, useDroppable } from '@dnd-kit/react';
import { isKeyboardEvent } from '@dnd-kit/dom/utilities';
import { SortableKeyboardPlugin } from '@dnd-kit/dom/sortable';
import { useSortable } from '@dnd-kit/react/sortable';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';

import { move } from '@/app/cardCommands';
import type { BoardColumn, Card } from '@/lib/boards';

import { ansagen, fokusZurueck, naechstenKlickSchlucken, sensoren } from './ziehen';

/** Spalte → Karten in der Reihenfolge, die gerade zu sehen ist. */
type Plan = Record<string, string[]>;

type ProviderProps = ComponentProps<typeof DragDropProvider>;

const RAND_PX = 28;
const WARTEN_REITER_MS = 250;
const WARTEN_RAND_MS = 550;

const planVon = (columns: readonly BoardColumn[]): Plan =>
  Object.fromEntries(columns.map(({ column, cards }) => [column.id, cards.map((c) => c.card.id)]));

const spalteVon = (plan: Plan, card: string): string | undefined =>
  Object.keys(plan).find((column) => plan[column]?.includes(card));

/** Regeln der Spalten (DESIGN.md 8.6, ADR 0004). Die Library kennt sie nicht, sie bleiben eigener Code. */
function fest({ column }: BoardColumn, quelle: string): boolean {
  return column.sets === 'done' || (column.sets === 'waiting' && column.id !== quelle);
}

function einsetzen(
  plan: Plan,
  columns: readonly BoardColumn[],
  card: Card,
  quelle: string,
  ziel: string,
  stelle: number,
): Plan {
  const group = columns.find(({ column }) => column.id === ziel);
  const jetzt = spalteVon(plan, card.id);
  if (!group || !jetzt) return plan;
  // In Done lässt sich nichts umsortieren.
  if (ziel === quelle && group.column.sets === 'done') return planVon(columns);
  const ohne = Object.fromEntries(
    Object.entries(plan).map(([id, cards]) => [id, cards.filter((item) => item !== card.id)]),
  );
  const liste = ohne[ziel] ?? [];
  let an = stelle;
  if (group.column.sets === 'done') an = 0;
  else if (fest(group, quelle)) {
    const nach = group.cards.findIndex((item) => item.card.position > card.position);
    an = nach < 0 ? liste.length : nach;
  }
  const neu = [...liste.slice(0, an), card.id, ...liste.slice(an)];
  if (jetzt === ziel && neu.join() === plan[ziel]?.join()) return plan;
  return { ...ohne, [ziel]: neu };
}

interface BoardZiehen {
  gezeigt: BoardColumn[];
  provider: ProviderProps;
  beginneBeruehrung: () => void;
  warZiehen: () => boolean;
}

export function useBoardZiehen({
  columns,
  phone,
  activeIndex,
  chooseColumn,
}: {
  columns: BoardColumn[];
  phone: boolean;
  activeIndex: number;
  chooseColumn: (index: number) => void;
}): BoardZiehen {
  const [plan, setPlan] = useState<Plan>();
  const gezogen = useRef<{ card: Card; quelle: string }>(undefined);
  /** Solange eine Karte am Finger hängt, ist dieselbe Bewegung kein Wischen zur nächsten Spalte. */
  const beruehrt = useRef(false);
  const wechsel = useRef<{ index: number; timer: ReturnType<typeof setTimeout> }>(undefined);
  useEffect(() => () => clearTimeout(wechsel.current?.timer), []);

  const karten = new Map(columns.flatMap(({ cards }) => cards.map((c) => [c.card.id, c] as const)));
  const gezeigt = plan
    ? columns.map(({ column }) => ({
        column,
        cards: (plan[column.id] ?? []).flatMap((id) => karten.get(id) ?? []),
      }))
    : columns;

  function wechselAbbrechen(): void {
    clearTimeout(wechsel.current?.timer);
    wechsel.current = undefined;
  }

  function zuSpalte(index: number): void {
    wechselAbbrechen();
    const ziel = columns[index]?.column.id;
    const { card, quelle } = gezogen.current ?? {};
    if (!ziel || !card || !quelle) return;
    setPlan((aktuell) => aktuell && einsetzen(aktuell, columns, card, quelle, ziel, 0));
    chooseColumn(index);
  }

  /** Am iPhone ist nur eine Spalte zu sehen: über einem Spaltennamen oder am Rand wechselt sie. */
  function gewuenschteSpalte({ x, y }: { x: number; y: number }): number | undefined {
    for (const name of document.querySelectorAll<HTMLElement>('[data-column-name]')) {
      const box = name.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) {
        return columns.findIndex(({ column }) => column.id === name.dataset.columnName);
      }
    }
    if (x < RAND_PX) return activeIndex - 1;
    if (x > window.innerWidth - RAND_PX) return activeIndex + 1;
    return undefined;
  }

  const provider: ProviderProps = {
    sensors: sensoren(false),
    plugins: (vorgabe) => [...vorgabe, ansagen, Feedback.configure({ dropAnimation: null })],
    onDragStart: ({ operation: { source } }) => {
      const eintrag = karten.get(String(source?.id));
      const start = planVon(columns);
      const quelle = eintrag && spalteVon(start, eintrag.card.id);
      if (!eintrag || !quelle) return;
      gezogen.current = { card: eintrag.card, quelle };
      beruehrt.current = true;
      setPlan(start);
    },
    onDragOver: (event) => {
      // Die Reihenfolge bestimmt der Plan, nicht das eingebaute Umsortieren.
      event.preventDefault();
      const { target, source, shape } = event.operation;
      const { card, quelle } = gezogen.current ?? {};
      if (!target || !source || !card || !quelle || target.id === source.id) return;
      setPlan((aktuell) => {
        if (!aktuell) return aktuell;
        const id = String(target.id);
        const jetzt = spalteVon(aktuell, card.id);
        if (id.startsWith('spalte:')) {
          const ziel = id.slice('spalte:'.length);
          if (ziel === jetzt) return aktuell;
          return einsetzen(aktuell, columns, card, quelle, ziel, aktuell[ziel]?.length ?? 0);
        }
        const ziel = spalteVon(aktuell, id);
        if (!ziel) return aktuell;
        const stelle = aktuell[ziel]?.indexOf(id) ?? 0;
        // Innerhalb einer Spalte nimmt die Karte den Platz der überfahrenen ein.
        const dahinter =
          ziel !== jetzt &&
          target.shape !== undefined &&
          (shape?.current.center.y ?? 0) > target.shape.center.y;
        return einsetzen(aktuell, columns, card, quelle, ziel, stelle + (dahinter ? 1 : 0));
      });
    },
    onDragMove: ({ operation, nativeEvent }) => {
      if (!phone || !(nativeEvent instanceof PointerEvent)) return;
      const { x, y } = operation.position.current;
      const index = gewuenschteSpalte({ x, y });
      if (index === undefined || index === activeIndex || !columns[index]) {
        wechselAbbrechen();
      } else if (wechsel.current?.index !== index) {
        wechselAbbrechen();
        const amRand = x < RAND_PX || x > window.innerWidth - RAND_PX;
        const timer = setTimeout(() => zuSpalte(index), amRand ? WARTEN_RAND_MS : WARTEN_REITER_MS);
        wechsel.current = { index, timer };
      }
    },
    onDragEnd: ({ canceled, nativeEvent }) => {
      wechselAbbrechen();
      if (nativeEvent instanceof PointerEvent) naechstenKlickSchlucken();
      const { card: gezogene } = gezogen.current ?? {};
      if (nativeEvent instanceof KeyboardEvent && gezogene) {
        fokusZurueck(`[data-card="${gezogene.id}"] .board-card-link`);
      }
      const { card, quelle } = gezogen.current ?? {};
      gezogen.current = undefined;
      const ziel = plan && card && spalteVon(plan, card.id);
      const group = columns.find(({ column }) => column.id === ziel);
      if (canceled || !card || !quelle || !ziel || !group || !karten.has(card.id)) {
        // Abgebrochen: am iPhone zurück zur Spalte, in der die Karte noch liegt.
        const zurueck = columns.findIndex(({ column }) => column.id === quelle);
        if (phone && zurueck >= 0 && zurueck !== activeIndex) chooseColumn(zurueck);
        setPlan(undefined);
        return;
      }
      const liste = plan[ziel] ?? [];
      const davor = liste[liste.indexOf(card.id) + 1] ?? '';
      if (ziel === quelle && liste.join() === planVon(columns)[quelle]?.join()) {
        setPlan(undefined);
        return;
      }
      // Die Karte wartet an ihrem neuen Platz auf die Antwort, statt kurz zurückzuspringen.
      void move(
        card,
        group.column,
        fest(group, quelle) ? undefined : davor,
        () => void setTimeout(() => setPlan((aktuell) => (aktuell === plan ? undefined : aktuell))),
      );
    },
  };

  return {
    gezeigt,
    provider,
    beginneBeruehrung: () => {
      beruehrt.current = false;
    },
    warZiehen: () => beruehrt.current,
  };
}

export function ZiehFlaeche({
  aktiv,
  provider,
  children,
}: {
  aktiv: boolean;
  provider: ProviderProps;
  children: ReactNode;
}): ReactNode {
  return aktiv ? <DragDropProvider {...provider}>{children}</DragDropProvider> : children;
}

export function ZiehKarte({
  card,
  name,
  column,
  index,
  children,
}: {
  card: Card;
  name: string;
  column: string;
  index: number;
  children: (refs: {
    ref: (element: Element | null) => void;
    handleRef: (element: Element | null) => void;
  }) => ReactNode;
}): ReactNode {
  const { ref, handleRef } = useSortable({
    id: card.id,
    index,
    group: column,
    type: 'karte',
    accept: 'karte',
    data: { name },
    plugins: [SortableKeyboardPlugin],
  });
  return children({ ref, handleRef });
}

/**
 * Wie heute zählt die ganze Höhe des Board: Auch unter einer kurzen Spalte losgelassen, landet die Karte in ihr.
 * Die eingebaute Erkennung nähme sonst die zuletzt überfahrene Spalte.
 */
const ganzeHoehe: CollisionDetector = ({ dragOperation, droppable }) => {
  const box = (droppable as unknown as Droppable).element?.getBoundingClientRect();
  const { x } = dragOperation.position.current;
  if (!box || isKeyboardEvent(dragOperation.activatorEvent) || x < box.left || x > box.right) {
    return null;
  }
  return {
    id: droppable.id,
    value: 1,
    type: CollisionType.PointerIntersection,
    priority: CollisionPriority.Low,
  };
};

export function ZielSpalte({
  column,
  children,
}: {
  column: BoardColumn['column'];
  children: (ref: (element: Element | null) => void) => ReactNode;
}): ReactNode {
  const { ref } = useDroppable({
    id: `spalte:${column.id}`,
    type: 'spalte',
    accept: 'karte',
    collisionPriority: CollisionPriority.Low,
    collisionDetector: ganzeHoehe,
    data: { name: column.name },
  });
  return children(ref);
}
