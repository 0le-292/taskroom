/** WEGWERF-MUSTER. Gemeinsame Einstellungen für @dnd-kit/react: Maus, langes Drücken, Tastatur. */
import { Accessibility, PointerActivationConstraints } from '@dnd-kit/dom';
import type { Draggable, Droppable } from '@dnd-kit/dom';
import { KeyboardSensor, PointerSensor } from '@dnd-kit/react';

/** So lange drücken, bis ein Element am Finger hängt; wandert der Finger vorher, ist es Scrollen. */
const LANGES_DRUECKEN_MS = 300;
const FINGER_TOLERANZ_PX = 8;

export function sensoren(ganzeFlaeche: boolean) {
  return [
    PointerSensor.configure({
      ...(ganzeFlaeche
        ? { activatorElements: (source: Draggable) => [source.element] }
        : undefined),
      activationConstraints: (event) =>
        event.pointerType === 'mouse'
          ? [new PointerActivationConstraints.Distance({ value: 5 })]
          : [
              new PointerActivationConstraints.Delay({
                value: LANGES_DRUECKEN_MS,
                tolerance: FINGER_TOLERANZ_PX,
              }),
            ],
      // Knöpfe und Links in der Zeile dürfen das Ziehen beginnen, ein Feld beim Tippen nicht.
      preventActivation: (event) =>
        event.target instanceof Element &&
        event.target.closest('input, textarea, .board-card-menu') !== null,
    }),
    KeyboardSensor.configure({
      // Enter öffnet weiter die Task, nur die Leertaste nimmt auf.
      keyboardCodes: {
        start: ['Space'],
        cancel: ['Escape'],
        end: ['Space', 'Enter', 'Tab'],
        up: ['ArrowUp'],
        down: ['ArrowDown'],
        left: ['ArrowLeft'],
        right: ['ArrowRight'],
      },
    }),
  ];
}

const nameVon = (ding: Draggable | Droppable | null | undefined): string =>
  (ding?.data as { name?: string } | undefined)?.name ?? '';

/** Ohne eigene Texte liest dnd-kit die internen Kennungen vor. */
export const ansagen = Accessibility.configure({
  screenReaderInstructions: {
    draggable:
      'Press space to pick up. Use the arrow keys to move, space to drop, escape to cancel.',
  },
  announcements: {
    dragstart: ({ operation }: { operation: { source: Draggable | null } }) =>
      `Picked up ${nameVon(operation.source)}`,
    dragover: ({
      operation,
    }: {
      operation: { source: Draggable | null; target: Droppable | null };
    }) => (operation.target ? `Over ${nameVon(operation.target)}` : undefined),
    dragend: ({
      operation,
      canceled,
    }: {
      operation: { source: Draggable | null };
      canceled: boolean;
    }) => `${nameVon(operation.source)} ${canceled ? 'returned' : 'dropped'}`,
  },
});

/** Am iPhone folgt auf langes Drücken ohne Bewegung noch ein Tippen. Es darf nichts öffnen. */
export function naechstenKlickSchlucken(): void {
  const schlucken = (event: MouseEvent): void => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener('click', schlucken, { capture: true, once: true });
  setTimeout(() => window.removeEventListener('click', schlucken, true), 80);
}

/** Nach dem Ablegen mit der Tastatur verliert das Element sonst den Fokus. */
export function fokusZurueck(selector: string): void {
  setTimeout(
    () => document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }),
    50,
  );
}
