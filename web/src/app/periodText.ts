import { t } from '@/i18n/en';
import { daysBetween, weekdayIndex } from '@/lib/days';
import { formatDayRange } from '@/lib/format';
import { WEEKDAYS } from '@/lib/teps';
import { weekTitleOf, type PeriodDays } from '@/lib/timeline';

/** `Thu`, independent of the time zone of the device. */
export function weekdayName(day: string): string {
  return t.teps.weekdays[WEEKDAYS[weekdayIndex(day)]!];
}

/** `Thu 14.01. – Sat 16.01., 3 days`, for a single day only `Thu 14.01.`. */
export function periodWithLength({ starts_on, ends_on }: PeriodDays, today: string): string {
  const range = formatDayRange(starts_on, ends_on, today, weekdayName);
  const days = daysBetween(starts_on, ends_on) + 1;
  return days === 1 ? range : t.timeline.withLength(range, t.timeline.length(days));
}

/** `This week`, `Next week` or `Week 2`. */
export function weekTitle(monday: string, today: string): string {
  const title = weekTitleOf(monday, today);
  switch (title.kind) {
    case 'this':
      return t.timeline.thisWeek;
    case 'next':
      return t.timeline.nextWeek;
    case 'number':
      return t.timeline.week(title.week);
  }
}
