import type { BlockedBy } from './blockers';
import { DAY_MS } from './format';
import { compare, oldestFirst } from './order';
import type { PickedDate } from './taskActions';
import type { Task } from './tasks';
import { isOpen } from './workset';

/**
 * Timeline (Spec M10, Stories 6 bis 18; GLOSSARY.md, Timeline, Period und Timeline view; ADR 0008; DESIGN.md 8.8). Was eine Period am
 * Server bewirkt, legen server/m10_timeline_*_test.go fest. Hier wird nur abgeleitet, was zu sehen ist.
 *
 * `data` sind alle Timelines des Nutzers mit ihren Periods, `undefined` heißt: noch nicht geladen oder Ladefehler. `tasks` ist der
 * Workset und dazu die länger erledigten Tasks mit Period, jede einmal. `today` ist überall der heutige Tag `YYYY-MM-DD` in Berlin
 * (`BerlinDayContext`): Wechselt er bei offenem Fenster, stimmt mit denselben Daten alles für den neuen Tag.
 */

/** Namen der Collections, wie in `server/migrations`. */
export const timelinesCollection = 'timelines';
export const periodsCollection = 'periods';

/** Eine Timeline, wie der Server sie liefert. Höchstens eine je Project. */
export interface Timeline {
  /** Vergibt die App (ADR 0002). */
  id: string;
  owner: string;
  project: string;
  /** 1 bis 60 Zeichen, getrimmt. */
  name: string;
  created: string;
  updated: string;
}

/** Eine Period, wie der Server sie liefert. Höchstens eine je Task; die App findet sie über `task`. */
export interface Period {
  /** Vergibt der Server. */
  id: string;
  owner: string;
  timeline: string;
  task: string;
  /** Erster Tag `YYYY-MM-DD`. */
  starts_on: string;
  /** Letzter Tag `YYYY-MM-DD`, zählt mit, nie vor `starts_on`. */
  ends_on: string;
  created: string;
  updated: string;
}

/** Beginn und Ende allein, zum Ändern. */
export type PeriodDays = Pick<Period, 'starts_on' | 'ends_on'>;

export interface TimelineData {
  timelines: readonly Timeline[];
  periods: readonly Period[];
}

/** Wie kräftig der Balken ist: machbar und Waiting `strong`, Snoozed und Blocked `light`, erledigt `done`. */
export type BarTone = 'strong' | 'light' | 'done';

/** Eine Task mit Period. */
export interface PlannedTask {
  task: Task;
  period: Period;
  tone: BarTone;
  /** Warnung `Ends after due date`. Nur an offenen Tasks. */
  endsAfterDue: boolean;
  /**
   * Warnung `Starts before “…” ends`: der offene Blocker mit Period, der am Tag des Beginns oder danach endet; bei mehreren der,
   * der am spätesten endet. Nur an offenen Tasks, auch an Waiting und Snoozed.
   */
  startsBefore: Task | null;
}

/** Alles, was eine Timeline zeigt. */
export interface TimelineTasks {
  /** Nach Beginn, dann Ende, dann früher angelegt zuerst. Erledigte stehen dabei. */
  planned: PlannedTask[];
  /** `Not scheduled yet`: offene Tasks ohne Period, früher angelegt zuerst. */
  unplanned: Task[];
}

/** Die Teile einer Period, die in einen Ausschnitt fallen, gezählt in Tagen ab seinem ersten (0). */
export interface BarSpan {
  from: number;
  to: number;
  /** Beginnt vor dem Ausschnitt: Die linke Kante ist gerade. */
  cutStart: boolean;
  /** Endet nach dem Ausschnitt: Die rechte Kante ist gerade. */
  cutEnd: boolean;
}

/** Ein Balken in einer Woche des Calendar. */
export interface CalendarBar extends BarSpan {
  planned: PlannedTask;
  /** Zeile unter den Tagen, ab 0. */
  row: number;
}

export interface CalendarWeek {
  /** Montag `YYYY-MM-DD`. */
  monday: string;
  bars: CalendarBar[];
}

/** Ein Abschnitt der Agenda. */
export interface AgendaWeek {
  monday: string;
  planned: PlannedTask[];
}

/** Überschrift einer Woche: `This week`, `Next week`, sonst `Week 2`. */
export type WeekTitle = { kind: 'this' } | { kind: 'next' } | { kind: 'number'; week: number };

const CALENDAR_WEEKS = 5;

/** Treat Berlin calendar days as UTC midnights, so a clock change never shifts one. */
export function addDays(day: string, offset: number): string {
  return new Date(Date.parse(day) + offset * DAY_MS).toISOString().slice(0, 10);
}

/** How many days `to` lies after `from`. */
export function daysBetween(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / DAY_MS;
}

/** Die Timeline eines Project, `undefined` = keine. */
export function timelineOf(
  data: TimelineData | undefined,
  projectId: string,
): Timeline | undefined {
  return data?.timelines.find((timeline) => timeline.project === projectId);
}

/** Die Period einer Task in der Timeline ihres Project, `undefined` = keine. */
export function periodOf(data: TimelineData | undefined, task: Task): Period | undefined {
  const timeline = timelineOf(data, task.project);
  return timeline && data?.periods.find((p) => p.task === task.id && p.timeline === timeline.id);
}

/**
 * Dieselben Daten mit anderen Tagen für einzelne Tasks, für die Anzeige beim Ziehen und bis der Server geantwortet hat. Zweimal leer
 * heißt: ohne Period.
 */
export function withPeriods(
  data: TimelineData,
  timelineId: string,
  changes: ReadonlyMap<string, PeriodDays>,
): TimelineData {
  if (!changes.size) return data;
  const old = new Map(data.periods.map((period) => [period.task, period]));
  const changed = [...changes].flatMap(([task, days]): Period[] =>
    days.starts_on
      ? [
          {
            ...(old.get(task) ?? { id: `new:${task}`, owner: '', task, created: '', updated: '' }),
            timeline: timelineId,
            ...days,
          },
        ]
      : [],
  );
  return {
    ...data,
    periods: [...data.periods.filter((period) => !changes.has(period.task)), ...changed],
  };
}

/**
 * Was gezogen wird: ein Balken (`move`), sein Beginn oder Ende, neue Tage über freie Tage (`across`) oder eine Task ohne Period auf
 * einen Tag (`place`).
 */
export type PeriodGrab =
  { kind: 'move' | 'start' | 'end'; days: PeriodDays } | { kind: 'across' | 'place' };

/** Die Tage, die beim Ziehen vom Tag `from` zum Tag `to` entstehen. `from` fehlt, wenn es nicht auf einem Tag begann. */
export function draggedDays(grab: PeriodGrab, from: string | undefined, to: string): PeriodDays {
  if (!('days' in grab)) {
    const other = grab.kind === 'across' ? (from ?? to) : to;
    return to < other ? { starts_on: to, ends_on: other } : { starts_on: other, ends_on: to };
  }
  const { starts_on, ends_on } = grab.days;
  switch (grab.kind) {
    case 'start':
      return { starts_on: to < ends_on ? to : ends_on, ends_on };
    case 'end':
      return { starts_on, ends_on: to > starts_on ? to : starts_on };
    case 'move': {
      const offset = daysBetween(from ?? to, to);
      return { starts_on: addDays(starts_on, offset), ends_on: addDays(ends_on, offset) };
    }
  }
}

/**
 * Was die Timeline zeigt: von selbst alle offenen Tasks ihres Project, dazu erledigte mit Period. Tasks im Trash fehlen, ebenso
 * solche, die inzwischen in einem anderen Project liegen. Gibt es die Timeline nicht, sind beide Listen leer.
 */
export function timelineTasksOf(
  data: TimelineData | undefined,
  tasks: readonly Task[],
  blockedBy: readonly BlockedBy[] | undefined,
  timelineId: string,
): TimelineTasks {
  const timeline = data?.timelines.find(({ id }) => id === timelineId);
  if (!data || !timeline) return { planned: [], unplanned: [] };
  const periods = new Map(
    data.periods
      .filter((period) => period.timeline === timelineId)
      .map((period) => [period.task, period]),
  );
  const shown = tasks.filter(
    ({ project, deleted_at }) => project === timeline.project && !deleted_at,
  );
  const open = new Map(shown.filter(isOpen).map((task) => [task.id, task]));
  const blockers = new Map<string, Task[]>();
  for (const pair of blockedBy ?? []) {
    const blocker = open.get(pair.blocker);
    if (blocker) blockers.set(pair.task, [...(blockers.get(pair.task) ?? []), blocker]);
  }
  const endOf = (task: Task) => periods.get(task.id)?.ends_on ?? '';

  const planned = shown.flatMap((task): PlannedTask[] => {
    const period = periods.get(task.id);
    if (!period) return [];
    if (!isOpen(task)) {
      return [{ task, period, tone: 'done', endsAfterDue: false, startsBefore: null }];
    }
    const holding = blockers.get(task.id) ?? [];
    const blocked = task.availability === 'available' && holding.length > 0;
    const [last] = [...holding].sort((a, b) => compare(endOf(b), endOf(a)) || oldestFirst(a, b));
    return [
      {
        task,
        period,
        tone: blocked || task.availability === 'snoozed' ? 'light' : 'strong',
        endsAfterDue: task.due_date !== '' && period.ends_on > task.due_date,
        startsBefore: last && endOf(last) >= period.starts_on ? last : null,
      },
    ];
  });
  return {
    planned: planned.sort(
      (a, b) =>
        compare(a.period.starts_on, b.period.starts_on) ||
        compare(a.period.ends_on, b.period.ends_on) ||
        oldestFirst(a.task, b.task),
    ),
    unplanned: [...open.values()].filter(({ id }) => !periods.has(id)).sort(oldestFirst),
  };
}

/**
 * Der Tag, den `Until it starts` in `Move` unter Snooze anbietet: der Beginn, aber nur, wenn er nach heute liegt. Sonst `null`, dann
 * fehlt der Eintrag. `period` ist die der Task, `undefined` = keine.
 */
export function snoozeUntilStart(
  period: Pick<Period, 'starts_on'> | undefined,
  today: string,
): PickedDate | null {
  return period && period.starts_on > today ? (period.starts_on as PickedDate) : null;
}

/** Der Montag der Woche, in der dieser Tag liegt. */
export function mondayOf(day: string): string {
  return addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
}

/** Die Überschrift der Woche, die an diesem Montag beginnt. Gezählt wird nach ISO 8601, wie in deutschen Kalendern. */
export function weekTitleOf(monday: string, today: string): WeekTitle {
  const weeks = daysBetween(mondayOf(today), monday) / 7;
  if (weeks === 0) return { kind: 'this' };
  if (weeks === 1) return { kind: 'next' };
  // ISO 8601: a week belongs to the year of its Thursday, and week 1 holds the first Thursday.
  const thursday = addDays(monday, 3);
  const dayOfYear = daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday);
  return { kind: 'number', week: Math.floor(dayOfYear / 7) + 1 };
}

/**
 * Der Balken einer Period in einem Ausschnitt aus `days` Tagen ab `firstDay`, für Weeks (alle Wochen) und die sieben Kästchen der Agenda
 * (eine Woche). Liegt sie ganz davor oder danach, steht in Weeks am Rand ein Knopf dorthin: `'before'` oder `'after'`.
 */
export function barSpanOf(
  period: Pick<Period, 'starts_on' | 'ends_on'>,
  firstDay: string,
  days: number,
): BarSpan | 'before' | 'after' {
  const from = daysBetween(firstDay, period.starts_on);
  const to = daysBetween(firstDay, period.ends_on);
  if (to < 0) return 'before';
  if (from >= days) return 'after';
  return {
    from: Math.max(from, 0),
    to: Math.min(to, days - 1),
    cutStart: from < 0,
    cutEnd: to >= days,
  };
}

/** Die Zeilen in Weeks: alle mit Period, auch außerhalb des Ausschnitts. Nur erledigte fehlen dann, sonst sammeln sie sich an. */
export function weeksRowsOf(
  planned: readonly PlannedTask[],
  firstDay: string,
  days: number,
): PlannedTask[] {
  return planned.filter(
    ({ tone, period }) => tone !== 'done' || typeof barSpanOf(period, firstDay, days) === 'object',
  );
}

/**
 * Der Calendar: fünf Wochen ab diesem Montag. Jeder Balken steht in jeder Woche, die er berührt, in der obersten Zeile, die an seinen Tagen
 * frei ist; gefüllt wird in der Reihenfolge von `planned`. So liegt nie etwas übereinander.
 */
export function calendarWeeksOf(
  planned: readonly PlannedTask[],
  firstMonday: string,
): CalendarWeek[] {
  return Array.from({ length: CALENDAR_WEEKS }, (_, index) => {
    const monday = addDays(firstMonday, 7 * index);
    /** The last occupied day of each row. Later bars never start before earlier ones. */
    const filled: number[] = [];
    const bars: CalendarBar[] = [];
    for (const entry of planned) {
      const span = barSpanOf(entry.period, monday, 7);
      if (typeof span === 'string') continue;
      const free = filled.findIndex((last) => last < span.from);
      const row = free === -1 ? filled.length : free;
      filled[row] = span.to;
      bars.push({ ...span, planned: entry, row });
    }
    return { monday, bars };
  });
}

/**
 * Der Calendar beim Ziehen: Alle anderen Balken behalten ihre Zeile, der gezogene steht in der obersten, die an seinen Tagen frei ist.
 * `weeks` ist der Calendar ohne die Änderung. Erst nach dem Loslassen wird neu gefüllt.
 */
export function calendarWithDragged(
  weeks: readonly CalendarWeek[],
  dragged: PlannedTask,
): CalendarWeek[] {
  return weeks.map(({ monday, bars }) => {
    const others = bars.filter(({ planned }) => planned.task.id !== dragged.task.id);
    const span = barSpanOf(dragged.period, monday, 7);
    if (typeof span === 'string') return { monday, bars: others };
    const taken = new Set(
      others.filter(({ from, to }) => from <= span.to && to >= span.from).map(({ row }) => row),
    );
    let row = 0;
    while (taken.has(row)) row++;
    return { monday, bars: [...others, { ...span, planned: dragged, row }] };
  });
}

/**
 * Die Agenda: nur offene Tasks, jede einmal, in der Woche ihres Beginns. Begann sie vor dieser Woche und reicht in sie hinein, steht sie
 * unter dieser Woche. Endete sie vor dieser Woche, steht sie oben unter ihrer alten. Wochen ohne Task fehlen.
 */
export function agendaOf(planned: readonly PlannedTask[], today: string): AgendaWeek[] {
  const thisWeek = mondayOf(today);
  const weeks = new Map<string, PlannedTask[]>();
  for (const entry of planned) {
    if (entry.tone === 'done') continue;
    const { starts_on, ends_on } = entry.period;
    const start = mondayOf(starts_on);
    const monday = start < thisWeek && ends_on >= thisWeek ? thisWeek : start;
    weeks.set(monday, [...(weeks.get(monday) ?? []), entry]);
  }
  return [...weeks]
    .sort(([a], [b]) => compare(a, b))
    .map(([monday, entries]) => ({ monday, planned: entries }));
}
