import { DAY_MS } from './format';

/** Arithmetic with Berlin calendar days `YYYY-MM-DD`. They count as UTC midnights, so a clock change never shifts one. */

export function addDays(day: string, offset: number): string {
  return new Date(Date.parse(day) + offset * DAY_MS).toISOString().slice(0, 10);
}

/** How many days `to` lies after `from`. */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

/** 0 for Monday to 6 for Sunday, as in `WEEKDAYS`. */
export function weekdayIndex(day: string): number {
  return (new Date(day).getUTCDay() + 6) % 7;
}

/** The Monday of the week this day belongs to. */
export function mondayOf(day: string): string {
  return addDays(day, -weekdayIndex(day));
}
