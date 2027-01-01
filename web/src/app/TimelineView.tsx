import { useQuery } from '@tanstack/react-query';
import { useContext, useLayoutEffect, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { LoadError } from '@/components/LoadError';
import { t } from '@/i18n/en';
import { formatDayRange } from '@/lib/format';
import { allDoneQuery, type Project } from '@/lib/tasks';
import {
  addDays,
  daysBetween,
  mondayOf,
  timelineTasksOf,
  type Timeline,
  type TimelineData,
} from '@/lib/timeline';

import { BerlinDayContext } from './berlinDay';
import { useBlockerContext } from './blockerContext';
import { useOpenCard } from './CardRows';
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

const ranges = [2, 4, 12] as const;
type Range = (typeof ranges)[number];

/** Below this width of the view the column with the titles is narrower, below the second one it is gone. */
const WIDE_VIEW_MIN = 760;
const COLUMN_VIEW_MIN = 520;
/** From this width of the days on, four weeks fit well. */
const FOUR_WEEKS_MIN = 700;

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
  const shown = timelineTasksOf(data, [...byId.values()], blockedBy, timeline.id);

  const [view, setView] = useState(() => readTimelineView(phone));
  const [range, setRange] = useState<Range>();
  /** Counted from this week, so the view moves on with the day. */
  const [shift, setShift] = useState(() => (phone ? (lastShift.get(timeline.id) ?? 0) : 0));
  const { ref: content, width } = useContentWidth();
  const layout = weeksLayout(width, phone, range);
  const firstDay = addDays(mondayOf(today), 7 * shift);
  const { panel, selected, setSelected, current, close } = useOpenCard([
    ...shown.planned.map(({ task }) => task),
    ...shown.unplanned,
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
    !shown.unplanned.length &&
    !shown.planned.some(({ tone }) => tone !== 'done');
  const shared = { shown, phone, selected, onOpen: setSelected };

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
        <div className="timeline-content" ref={content}>
          {empty ? <p className="task-view-quiet">{t.timeline.noTasks}</p> : null}
          {view === 'agenda' ? (
            <TimelineAgenda {...shared} />
          ) : view === 'calendar' ? (
            <TimelineCalendar {...shared} firstMonday={firstDay} />
          ) : width > 0 ? (
            <TimelineWeeks
              {...shared}
              firstDay={firstDay}
              layout={layout}
              onGoTo={(day) => goTo(daysBetween(mondayOf(today), mondayOf(day)) / 7)}
            />
          ) : null}
        </div>
      </div>
      {!phone && current ? (
        <BoardTask key={current.id} task={current} project={project} onClose={close} />
      ) : null}
    </>
  );
}
