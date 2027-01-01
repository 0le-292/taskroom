import { isBlocked, type BlockedBy } from './blockers';
import { compare, oldestFirst } from './order';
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
const DAY = 24 * 60 * 60 * 1000;
function shift(day: string, offset: number) {
  return new Date(Date.parse(day) + offset * DAY).toISOString().slice(0, 10);
}
function daysBetween(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / DAY;
}
/** Die Timeline eines Project, `undefined` = keine. */
export function timelineOf(
  data: TimelineData | undefined,
  projectId: string,
): Timeline | undefined {
  return data?.timelines.find((timeline) => timeline.project === projectId);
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
  const timeline = data?.timelines.find((t) => t.id === timelineId);
  if (!data || !timeline) return { planned: [], unplanned: [] };
  const periods = new Map(
    data.periods.filter((p) => p.timeline === timelineId).map((p) => [p.task, p]),
  );
  const own = tasks.filter((t) => t.project === timeline.project && !t.deleted_at);
  const open = new Map(own.filter(isOpen).map((t) => [t.id, t]));
  const planned = own.flatMap((task): PlannedTask[] => {
    const period = periods.get(task.id);
    if (!period) return [];
    if (!isOpen(task))
      return [{ task, period, tone: 'done', endsAfterDue: false, startsBefore: null }];
    let startsBefore: Task | null = null;
    let latest = '';
    for (const pair of blockedBy ?? []) {
      const blocker = pair.task === task.id ? open.get(pair.blocker) : undefined;
      const end = blocker && periods.get(blocker.id)?.ends_on;
      if (blocker && end && end >= period.starts_on && end > latest) {
        startsBefore = blocker;
        latest = end;
      }
    }
    return [
      {
        task,
        period,
        tone:
          task.availability === 'snoozed' || isBlocked(task, tasks, blockedBy) ? 'light' : 'strong',
        endsAfterDue: !!task.due_date && period.ends_on > task.due_date,
        startsBefore,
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
    unplanned: [...open.values()].filter((t) => !periods.has(t.id)).sort(oldestFirst),
  };
}

export function snoozeUntilStart(
  period: Pick<Period, 'starts_on'> | undefined,
  today: string,
): string | null {
  return period && period.starts_on > today ? period.starts_on : null;
}

/** Der Montag der Woche, in der dieser Tag liegt. */
export function mondayOf(day: string): string {
  return shift(day, -((new Date(day).getUTCDay() + 6) % 7));
}

/** Die Überschrift der Woche, die an diesem Montag beginnt. Gezählt wird nach ISO 8601, wie in deutschen Kalendern. */
export function weekTitleOf(monday: string, today: string): WeekTitle {
  const current = mondayOf(today);
  if (monday === current) return { kind: 'this' };
  if (monday === shift(current, 7)) return { kind: 'next' };
  const thursday = shift(monday, 3);
  return {
    kind: 'number',
    week: Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1,
  };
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
    from: Math.max(0, from),
    to: Math.min(days - 1, to),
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
    ({ tone, period }) => tone !== 'done' || typeof barSpanOf(period, firstDay, days) !== 'string',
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
  return Array.from({ length: 5 }, (_, index) => {
    const monday = shift(firstMonday, 7 * index);
    const lastInRow: number[] = [];
    const bars = planned.flatMap((entry): CalendarBar[] => {
      const span = barSpanOf(entry.period, monday, 7);
      if (typeof span === 'string') return [];
      let row = lastInRow.findIndex((last) => last < span.from);
      if (row < 0) row = lastInRow.length;
      lastInRow[row] = span.to;
      return [{ ...span, planned: entry, row }];
    });
    return { monday, bars };
  });
}

/**
 * Die Agenda: nur offene Tasks, jede einmal, in der Woche ihres Beginns. Begann sie vor dieser Woche und reicht in sie hinein, steht sie
 * unter dieser Woche. Endete sie vor dieser Woche, steht sie oben unter ihrer alten. Wochen ohne Task fehlen.
 */
export function agendaOf(planned: readonly PlannedTask[], today: string): AgendaWeek[] {
  const current = mondayOf(today);
  const weeks = new Map<string, PlannedTask[]>();
  for (const entry of planned) {
    if (entry.tone === 'done') continue;
    const start = mondayOf(entry.period.starts_on);
    const monday = start < current && entry.period.ends_on >= current ? current : start;
    weeks.set(monday, [...(weeks.get(monday) ?? []), entry]);
  }
  return Array.from(weeks, ([monday, list]) => ({ monday, planned: list })).sort((a, b) =>
    compare(a.monday, b.monday),
  );
}
