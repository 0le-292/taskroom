import { useLayoutEffect, useRef, useState } from 'react';

/** Weeks shown at once in Weeks. */
export const ranges = [2, 4, 12] as const;
export type Range = (typeof ranges)[number];

/** Below this width of the view the column with the titles is narrower, below the second one it is gone. */
const WIDE_VIEW_MIN = 760;
const COLUMN_VIEW_MIN = 520;
/** From this width of the days on, four weeks fit well. */
const FOUR_WEEKS_MIN = 700;

/** So many weeks are named by their first day alone. */
export const MANY_WEEKS = 12;

export interface WeeksLayout {
  weeks: number;
  /** Without a column for the titles: They stand above each track. */
  stacked: boolean;
  narrow: boolean;
  /** Width of one day in pixels. */
  dayWidth: number;
}

/** The width left for the content, read from the scrolling element. */
export function useContentWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(entry.contentRect.width);
    });
    const style = getComputedStyle(element);
    setWidth(element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
}

export function weeksLayout(width: number, phone: boolean, range: Range | undefined): WeeksLayout {
  const styles = getComputedStyle(document.documentElement);
  const size = (name: string) => parseFloat(styles.getPropertyValue(name));
  const stacked = phone || width < COLUMN_VIEW_MIN;
  const narrow = width < WIDE_VIEW_MIN;
  const label = stacked
    ? 0
    : size(narrow ? '--width-timeline-label-narrow' : '--width-timeline-label');
  const track = width - label;
  const weeks = phone ? 2 : (range ?? (track >= FOUR_WEEKS_MIN ? 4 : 2));
  return {
    weeks,
    stacked,
    narrow,
    dayWidth:
      (track -
        (weeks - 1) *
          size(weeks >= MANY_WEEKS ? '--timeline-week-gap-many' : '--timeline-week-gap')) /
      (7 * weeks),
  };
}
