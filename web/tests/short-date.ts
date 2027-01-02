/** The displayed calendar date, with the year only outside the current year in Berlin. */
export function shortDate(day: string, today = new Date()): string {
  const date = new Date(day);
  const yearFormat = new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    year: 'numeric',
  });
  const sameYear = yearFormat.format(date) === yearFormat.format(today);
  return new Intl.DateTimeFormat('de-DE', {
    timeZone: 'Europe/Berlin',
    day: '2-digit',
    month: '2-digit',
    ...(!sameYear && { year: 'numeric' }),
  }).format(date);
}
