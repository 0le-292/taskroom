/** What dragging cards and periods with the mouse has in common. */

/** Less than this is a click. */
export const HOLD_DISTANCE = 5;

/** The mouse was released over a link or a button, but this was no click. */
export function swallowClick(): void {
  const prevent = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener('click', prevent, { once: true, capture: true });
  setTimeout(() => window.removeEventListener('click', prevent, true), 0);
}

/** Safari would mark text on the way, drag that text at the next attempt and end ours. */
export function preventMarking(signal: AbortSignal): void {
  for (const own of ['selectstart', 'dragstart']) {
    window.addEventListener(own, (event) => event.preventDefault(), { signal });
  }
}

/** How far to scroll while the mouse is this near to an edge, negative towards the start. */
export function edgeSpeed(position: number, min: number, max: number, edge: number): number {
  return (Math.max(0, position - max + edge) - Math.max(0, min + edge - position)) / 2;
}

/** The size of the area at an edge that scrolls. */
export const edgeSize = (element: Element) =>
  parseFloat(getComputedStyle(element).getPropertyValue('--size-control'));
