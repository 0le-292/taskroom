import { deviceSetting } from './deviceSetting';

/** Device preference applied through the root element, like Animation strength. */
export const columnStyles = ['panels', 'lines'] as const;
export type ColumnStyle = (typeof columnStyles)[number];

export const {
  read: readColumnStyle,
  apply: applyColumnStyle,
  choose: chooseColumnStyle,
} = deviceSetting('columnStyle', columnStyles, 'panels', (value) => {
  document.documentElement.dataset.columnStyle = value;
});
