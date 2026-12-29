import { accentBases, accentRoles, projectBases, projectRoles } from './colorRoles';

/** Generate static rules once. Switching a preference only changes a root attribute. */
export function paletteCss(): string {
  return (['light', 'dark'] as const)
    .map((look) => {
      const root = `:root[data-appearance="${look}"]`;
      const accents = Object.entries(accentBases).map(([name, bases]) => {
        const c = accentRoles(bases[look], look);
        return `${root}[data-accent-color="${name}"] {
 --accent:${c.accent}; --accent-text:${c.accentText}; --on-accent:${c.onAccent};
 --accent-hover:${c.accentHover}; --accent-pressed:${c.accentPressed};
 --accent-soft:${c.accentSoft}; --accent-soft-pressed:${c.accentSoftPressed};
 }`;
      });
      const projects = Object.entries(projectBases).map(([name, bases]) => {
        const c = projectRoles(bases[look], look);
        return `${root} [data-project-color="${name}"] {
 --project-surface:${c.surface}; --project-text:${c.text}; --project-bar:${c.bar};
 }`;
      });
      return [...accents, ...projects].join('\n');
    })
    .join('\n');
}
