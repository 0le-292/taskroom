import { useQuery } from '@tanstack/react-query';
import { useContext, useLayoutEffect, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { t } from '@/i18n/en';
import { formatDayRange } from '@/lib/format';
import { allDoneQuery, type Project, type Task } from '@/lib/tasks';
import {
  addDays,
  daysBetween,
  mondayOf,
  timelineTasksOf,
  withPeriods,
  type PeriodDays,
  type Timeline,
  type TimelineData,
} from '@/lib/timeline';

import { BerlinDayContext } from './berlinDay';
import { BlockerContext, useBlockerContext } from './blockerContext';
import { useOpenCard } from './CardRows';
import { PeriodDragTip } from './PeriodDragTip';
import { planTask } from './periodCommands';
import { PlanDialog } from './PlanDialog';
import { BoardTask } from './TaskView';
import { TimelineAgenda } from './TimelineAgenda';
import { TimelineCalendar } from './TimelineCalendar';
import {
  chooseTimelineView,
  readTimelineView,
  timelineViews,
  type TimelineViewName,
} from './timelineSetting';
import { MANY_WEEKS, TimelineWeeks, type WeeksLayout } from './TimelineWeeks';
import { dayAt, usePeriodDrag, type StartPeriodDrag, type TaskGrab } from './usePeriodDrag';

const ranges = [2, 4, 12] as const;
type Range = (typeof ranges)[number];

/** Below this width of the view the column with the titles is narrower, below the second one it is gone. */
const WIDE_VIEW_MIN = 760;
const COLUMN_VIEW_MIN = 520;
/** From this width of the days on, four weeks fit well. */
const FOUR_WEEKS_MIN = 700;

/** Stands for the task that does not exist yet while its days are being chosen. */
const NEW_TASK = 'new';

function newTaskFor(project: string, days: PeriodDays, today: string): Task {
  return {
    id: NEW_TASK,
    owner: '',
    title: t.timeline.newTask,
    status: 'open',
    availability: days.starts_on > today ? 'snoozed' : 'available',
    area: '',
    project,
    inbox_at: '',
    snooze_date: '',
    today_mark: '',
    note: '',
    due_date: '',
    repeat: '',
    repeat_day: 0,
    show_in_inbox: 0,
    next_task: '',
    completed_at: '',
    deleted_at: '',
    created: '',
    updated: '',
  };
}

/** On the phone a task covers the timeline. Coming back shows the same weeks, until the next start of the app. */
const lastShift = new Map<string, number>();

/** The width left for the content, read from the scrolling element. */
function useContentWidth() {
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

function weeksLayout(width: number, phone: boolean, range: Range | undefined): WeeksLayout {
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

export function TimelineView({
  timeline,
  data,
  project,
  phone,
  panelId,
  tabId,
}: {
  timeline: Timeline;
  data: TimelineData;
  project: Project;
  phone: boolean;
  panelId: string;
  tabId: string;
}): React.JSX.Element {
  const today = useContext(BerlinDayContext);
  const { tasks, blockedBy, workset, pairs } = useBlockerContext();
  const done = useQuery(allDoneQuery);
  // Newer workset entries win during a refresh, including those now open or in Trash.
  const byId = new Map((done.data ?? []).map((task) => [task.id, task]));
  for (const task of tasks) byId.set(task.id, task);

  const [view, setView] = useState(() => readTimelineView(phone));
  const [range, setRange] = useState<Range>();
  /** Counted from this week, so the view moves on with the day. */
  const [shift, setShift] = useState(() => (phone ? (lastShift.get(timeline.id) ?? 0) : 0));
  const { ref: content, width } = useContentWidth();
  const layout = weeksLayout(width, phone, range);
  const firstDay = addDays(mondayOf(today), 7 * shift);

  /** Days released but not yet answered. Without them the bar would stand at its old place for a moment. */
  const [pending, setPending] = useState<ReadonlyMap<string, PeriodDays>>(new Map());
  /** The days of a new task while its title is asked for. */
  const [planning, setPlanning] = useState<PeriodDays>();
  const live = {
    data: withPeriods(data, timeline.id, pending),
    tasks: [...byId.values()],
    blockedBy,
    context: { workset, pairs },
  };
  const drag = usePeriodDrag<typeof live>({ rows: view === 'calendar', onDrop });
  const { held } = drag;
  const { data: source, tasks: all, blockedBy: links, context } = held?.snapshot ?? live;
  const tasksWith = (changes: ReadonlyMap<string, PeriodDays>, more: readonly Task[] = []) =>
    timelineTasksOf(
      withPeriods(source, timeline.id, changes),
      [...all, ...more],
      links,
      timeline.id,
    );
  /** Without the change being dragged. Gives every task its place. */
  const settled = tasksWith(new Map());
  const draft = held ? (held.grab.task ? undefined : held.days) : planning;
  const shown =
    held?.grab.task && held.days
      ? tasksWith(new Map([[held.grab.task.id, held.days]]))
      : draft
        ? tasksWith(new Map([[NEW_TASK, draft]]), [newTaskFor(project.id, draft, today)])
        : settled;

  function onDrop({ task, ...grab }: TaskGrab, days: PeriodDays): void {
    if (!task) setPlanning(days);
    else if (
      !('days' in grab) ||
      grab.days.starts_on !== days.starts_on ||
      grab.days.ends_on !== days.ends_on
    ) {
      setPending((now) => new Map(now).set(task.id, days));
      void planTask(task, timeline, days).then(() =>
        setPending((now) => {
          // A later drag of the same task is still waiting for its own answer.
          if (now.get(task.id) !== days) return now;
          const rest = new Map(now);
          rest.delete(task.id);
          return rest;
        }),
      );
    }
  }
  const onGrab: StartPeriodDrag = (event, grab) => drag.start(event, content.current, grab, live);
  /** A click on a free day plans this one day. */
  function onPlan(event: { clientX: number; clientY: number }): void {
    const day = content.current && dayAt(content.current, event, view === 'calendar');
    if (day) setPlanning({ starts_on: day, ends_on: day });
  }

  const { panel, selected, setSelected, current, close } = useOpenCard([
    ...settled.planned.map(({ task }) => task),
    ...settled.unplanned,
  ]);

  function goTo(next: number): void {
    setShift(next);
    lastShift.set(timeline.id, next);
  }
  function chooseView(next: TimelineViewName): void {
    setView(next);
    chooseTimelineView(next);
    goTo(0);
  }
  const step = view === 'calendar' ? 4 : Math.max(1, layout.weeks / 2);
  // The month most of the five weeks belong to.
  const [year = '', month = ''] = addDays(firstDay, 17).split('-');

  const errors = [
    { query: workset, message: t.inbox.loadFailed },
    { query: done, message: t.projects.doneLoadFailed },
    { query: pairs, message: t.blockers.loadFailed },
  ];
  const empty =
    workset.isSuccess &&
    !settled.unplanned.length &&
    !settled.planned.some(({ tone }) => tone !== 'done');
  const shared = { shown, phone, selected, onOpen: setSelected };
  const editing = {
    settled,
    draft: shown.planned.find(({ task }) => task.id === NEW_TASK),
    heldTask: held?.grab.task?.id,
    onGrab: phone ? undefined : onGrab,
  };

  return (
    <>
      <div
        ref={panel}
        className="project-board timeline"
        id={panelId}
        role="tabpanel"
        aria-labelledby={tabId}
      >
        {errors.map(({ query, message }) =>
          query.isError ? (
            <LoadError
              key={message}
              className="board-feedback"
              message={message}
              retry={() => void query.refetch()}
            />
          ) : null,
        )}
        <header className="timeline-header">
          <div className="segments timeline-view-choice" role="group" aria-label={t.timeline.view}>
            {timelineViews.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={view === name}
                onClick={() => chooseView(name)}
              >
                {t.timeline.views[name]}
              </button>
            ))}
          </div>
          {view === 'agenda' ? null : (
            <>
              <h2 aria-live="polite">
                {view === 'weeks'
                  ? formatDayRange(firstDay, addDays(firstDay, 7 * layout.weeks - 1), today)
                  : t.timeline.month(t.timeline.months[Number(month) - 1]!, year)}
              </h2>
              {view === 'weeks' && !phone ? (
                <div className="segments" role="group" aria-label={t.timeline.range}>
                  {ranges.map((weeks) => (
                    <button
                      key={weeks}
                      type="button"
                      aria-pressed={layout.weeks === weeks}
                      onClick={() => setRange(weeks)}
                    >
                      {t.timeline.ranges[weeks]}
                    </button>
                  ))}
                </div>
              ) : null}
              <div className="timeline-paging">
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t.timeline.earlier}
                  onClick={() => goTo(shift - step)}
                >
                  <Icon name="chevronLeft" />
                </button>
                <button type="button" className="button button-secondary" onClick={() => goTo(0)}>
                  {t.timeline.today}
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t.timeline.later}
                  onClick={() => goTo(shift + step)}
                >
                  <Icon name="chevronRight" />
                </button>
              </div>
            </>
          )}
        </header>
        <div
          className="timeline-content"
          ref={content}
          data-view={view}
          data-held={held ? held.grab.kind : undefined}
        >
          <BlockerContext.Provider value={context}>
            {empty ? <p className="task-view-quiet">{t.timeline.noTasks}</p> : null}
            {view === 'agenda' ? (
              <TimelineAgenda {...shared} />
            ) : view === 'calendar' ? (
              <TimelineCalendar {...shared} {...editing} firstMonday={firstDay} onPlan={onPlan} />
            ) : width > 0 ? (
              <TimelineWeeks
                {...shared}
                {...editing}
                firstDay={firstDay}
                onPlan={onPlan}
                onNewTask={() => {
                  const last = addDays(firstDay, 7 * layout.weeks - 1);
                  const day = firstDay <= today && today <= last ? today : firstDay;
                  setPlanning({ starts_on: day, ends_on: day });
                }}
                layout={layout}
                onGoTo={(day) => goTo(daysBetween(mondayOf(today), mondayOf(day)) / 7)}
              />
            ) : null}
          </BlockerContext.Provider>
        </div>
      </div>
      {held?.days ? <PeriodDragTip days={held.days} pointer={drag.pointer} /> : null}
      {planning ? (
        <PlanDialog timeline={timeline} days={planning} onClose={() => setPlanning(undefined)} />
      ) : null}
      {!phone && current ? (
        <BoardTask key={current.id} task={current} project={project} onClose={close} />
      ) : null}
    </>
  );
}
