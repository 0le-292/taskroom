import { deviceSetting } from './deviceSetting';

/** The Timeline view last chosen on this device, for all projects (Spec M10, story 7). */
export const timelineViews = ['weeks', 'calendar', 'agenda'] as const;
export type TimelineViewName = (typeof timelineViews)[number];

const setting = deviceSetting(
  'timelineView',
  ['', ...timelineViews] as const,
  '',
  () => undefined, // Read when a timeline opens.
);

export function readTimelineView(phone: boolean): TimelineViewName {
  return setting.read() || (phone ? 'agenda' : 'calendar');
}

export const chooseTimelineView: (view: TimelineViewName) => void = setting.choose;
