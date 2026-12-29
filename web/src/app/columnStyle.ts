/** Device preference applied through the root element, like Animation strength. */
export const columnStyles = ['panels', 'lines'] as const;
export type ColumnStyle = (typeof columnStyles)[number];

const storageKey = 'taskroom.columnStyle';

export function readColumnStyle(): ColumnStyle {
  try {
    const saved = localStorage.getItem(storageKey);
    return columnStyles.find((style) => style === saved) ?? 'panels';
  } catch {
    return 'panels';
  }
}

export function applyColumnStyle(style = readColumnStyle()): void {
  document.documentElement.dataset.columnStyle = style;
}

export function chooseColumnStyle(style: ColumnStyle): void {
  applyColumnStyle(style);
  try {
    localStorage.setItem(storageKey, style);
  } catch {
    // The choice still works for this visit when browser storage is unavailable.
  }
}
