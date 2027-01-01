import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { ActionSheet } from '@/components/ActionSheet';
import { DialogShell } from '@/components/DialogShell';
import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
import { ProjectSymbol } from '@/components/ProjectSymbol';
import { TaskCheck } from '@/components/TaskCheck';
import { t } from '@/i18n/en';
import { newTaskId } from '@/lib/taskActions';
import {
  AREAS,
  PROJECT_COLORS,
  PROJECT_NAME_MAX_LENGTH,
  ProjectAlreadyCreatedError,
  createProject,
  deleteProject,
  projectHasTasks,
  projectProgressQuery,
  projectsQuery,
  updateProject,
  type Area,
  type Project,
  type ProjectColor,
  type ProjectDisplay,
} from '@/lib/tasks';

import { dropDraftsIn, useCreationDraft, type CreationDraft } from './creationDraft';
import { SymbolPicker } from './SymbolPicker';
import { queryClient } from './queryClient';

type ProjectAction = 'edit' | 'delete';
type ProjectChange = { type: 'create' } | { type: ProjectAction; project: Project };

function ProjectChoices({
  project,
  menu,
  select,
}: {
  project: Project;
  menu: boolean;
  select: (action: ProjectAction) => void;
}): React.JSX.Element {
  const references = useQuery({
    queryKey: ['project-task-references', project.id],
    queryFn: () => projectHasTasks(project.id),
    gcTime: 0,
  });

  function choice(action: ProjectAction, icon: React.JSX.Element): React.JSX.Element {
    const label = t.projects[action];
    return menu ? (
      <MenuItem
        danger={action === 'delete'}
        icon={icon}
        label={label}
        onSelect={() => select(action)}
      />
    ) : (
      <button
        type="button"
        className="menu-item"
        data-danger={action === 'delete' || undefined}
        onClick={() => select(action)}
      >
        {icon}
        {label}
      </button>
    );
  }

  return (
    <>
      {choice('edit', <Icon name="pencil" />)}

      {!references.isFetching && references.data === false && !references.isError
        ? choice('delete', <Icon name="trash" />)
        : null}
      {references.isError ? (
        <>
          <p className="project-reference-error" role="alert">
            {t.projects.referencesLoadFailed}
          </p>
          <button
            type="button"
            className="menu-item"
            role={menu ? 'menuitem' : undefined}
            onClick={() => void references.refetch()}
          >
            {t.inbox.retry}
          </button>
        </>
      ) : null}
    </>
  );
}

export function ProjectActions({ project }: { project: Project }): React.JSX.Element {
  const [action, setAction] = useState<ProjectAction>();
  const [sheet, setSheet] = useState(false);
  const desktop = useRef<HTMLDivElement>(null);
  const phone = useRef<HTMLButtonElement>(null);
  const label = t.projects.actions(project.name);

  return (
    <>
      <div className="project-actions-desktop" ref={desktop}>
        <Menu
          align="end"
          triggerClassName="icon-button"
          triggerLabel={label}
          trigger={<Icon name="more" />}
        >
          {(close) => (
            <ProjectChoices
              project={project}
              menu
              select={(selected) => {
                desktop.current?.querySelector('button')?.focus();
                close();
                setAction(selected);
              }}
            />
          )}
        </Menu>
      </div>
      <button
        type="button"
        className="icon-button project-actions-phone"
        ref={phone}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={sheet}
        onClick={() => setSheet(true)}
      >
        <Icon name="more" />
      </button>
      {sheet ? (
        <ActionSheet title={label} testid="project-actions" onClose={() => setSheet(false)}>
          <ProjectChoices
            project={project}
            menu={false}
            select={(selected) => {
              phone.current?.focus();
              setSheet(false);
              setAction(selected);
            }}
          />
        </ActionSheet>
      ) : null}
      {action ? (
        <ProjectDialog change={{ type: action, project }} onClose={() => setAction(undefined)} />
      ) : null}
    </>
  );
}

/** Only what was changed here, so that a change from another device meanwhile is kept. */
function changedFields<T extends Partial<Project>>(before: Project | undefined, after: T) {
  return Object.fromEntries(
    Object.entries(after).filter(([field, value]) => before?.[field as keyof Project] !== value),
  ) as Partial<T>;
}

type ProjectDraft = CreationDraft &
  Required<ProjectDisplay> & {
    area: Area | '';
    /** An earlier attempt has arrived after all, in this Area. */
    createdIn?: Area | undefined;
  };

/** The color the server would hand out next (server/projects.go). */
function nextColor(): ProjectColor {
  const palette = ['blue', 'green', 'violet', 'amber', 'rose', 'teal', 'orange', 'lime'] as const;
  const latest = queryClient
    .getQueryData(projectsQuery.queryKey)
    ?.toSorted((a, b) => a.created.localeCompare(b.created))
    .at(-1);
  return palette[latest ? (palette.indexOf(latest.color) + 1) % palette.length : 0]!;
}

export function ProjectDialog({
  change,
  onClose,
}: {
  change: ProjectChange;
  onClose: () => void;
}): React.JSX.Element {
  const project = change.type === 'create' ? undefined : change.project;
  const { draft, update, drop } = useCreationDraft<ProjectDraft>(
    project ? undefined : ['project'],
    () => ({
      id: project?.id ?? newTaskId(),
      name: project?.name ?? '',
      area: '',
      color: project?.color ?? nextColor(),
      symbol: project?.symbol ?? '',
      hide_progress: project?.hide_progress ?? false,
    }),
  );
  const { id, name, area, color, symbol, hide_progress } = draft;
  const titleId = useId();
  const nameErrorId = useId();
  const title = t.projects[change.type];
  const trimmedName = name.trim();
  const nameTooLong = Array.from(trimmedName).length > PROJECT_NAME_MAX_LENGTH;
  const save = useMutation({
    networkMode: 'always',
    mutationFn: async () => {
      const display = { color, symbol, hide_progress };
      switch (change.type) {
        case 'create':
          if (area !== '') await createProject(id, trimmedName, area, display);
          break;
        case 'edit':
          await updateProject(id, changedFields(project, { name: trimmedName, ...display }));
          break;
        case 'delete':
          await deleteProject(id);
          dropDraftsIn(id);
          break;
      }
    },
    onError: (error) => {
      const createdIn = error instanceof ProjectAlreadyCreatedError ? error.area : undefined;
      update({ failed: true, createdIn });
      if (createdIn) {
        update({ area: createdIn });
        void queryClient.invalidateQueries({ queryKey: projectsQuery.queryKey });
      }
    },
    onSuccess: async () => {
      drop();
      void queryClient.invalidateQueries({ queryKey: projectProgressQuery.queryKey });
      await queryClient.invalidateQueries({ queryKey: projectsQuery.queryKey, exact: true });
      onClose();
    },
  });
  // The Area cannot change later, so nothing is chosen in advance.
  const invalid =
    (change.type === 'create' && area === '') ||
    (change.type !== 'delete' && (!trimmedName || nameTooLong));

  return (
    <DialogShell
      title={title}
      titleId={titleId}
      testid="project-dialog"
      scrimClassName="form-scrim"
      preventDismiss={save.isPending}
      fitVisualViewport
      onClose={onClose}
    >
      <form
        className="dialog-form"
        data-project-color={color}
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid && !save.isPending) save.mutate();
        }}
      >
        {change.type !== 'delete' ? (
          <label className="field">
            <input
              className="input"
              placeholder={t.projects.name}
              aria-label={t.projects.name}
              value={name}
              onChange={(event) => update({ name: event.target.value })}
              aria-invalid={nameTooLong || undefined}
              aria-describedby={nameTooLong ? nameErrorId : undefined}
              autoComplete="off"
              autoFocus
              readOnly={save.isPending}
            />
            {nameTooLong ? (
              <span className="field-error" id={nameErrorId}>
                {t.projects.nameTooLong(PROJECT_NAME_MAX_LENGTH)}
              </span>
            ) : null}
          </label>
        ) : null}
        {change.type === 'create' ? (
          <fieldset className="project-options">
            <legend className="field-label">{t.projects.area}</legend>
            {AREAS.map((option) => (
              <label className="project-option" data-area={option} key={option}>
                <input
                  type="radio"
                  name="area"
                  checked={area === option}
                  onChange={() => update({ area: option })}
                  disabled={save.isPending}
                />
                <span>{t.areaFilter.options[option]}</span>
              </label>
            ))}
          </fieldset>
        ) : null}
        {change.type !== 'delete' ? (
          <>
            <fieldset className="project-options project-colors">
              <legend className="field-label">{t.projects.color}</legend>
              {PROJECT_COLORS.map((option) => (
                <label className="project-option" key={option}>
                  <input
                    type="radio"
                    name="color"
                    aria-label={t.projects.colors[option]}
                    checked={color === option}
                    onChange={() => update({ color: option })}
                    disabled={save.isPending}
                  />
                  <span className="project-swatch" data-project-color={option} aria-hidden="true" />
                </label>
              ))}
            </fieldset>
            <SymbolPicker
              value={symbol}
              choose={(key) => update({ symbol: key })}
              disabled={save.isPending}
            />
            <label className="project-progress-choice">
              <input
                type="checkbox"
                checked={!hide_progress}
                onChange={(event) => update({ hide_progress: !event.target.checked })}
                disabled={save.isPending}
              />
              <TaskCheck done={!hide_progress} />
              {t.projects.showProgress}
            </label>
          </>
        ) : null}
        {change.type === 'delete' ? (
          <p>
            <ProjectSymbol symbol={change.project.symbol} />{' '}
            {t.projects.deletePrompt(change.project.name)}
          </p>
        ) : null}
        {draft.failed && !save.isPending ? (
          <p className="field-error" role="alert">
            {draft.createdIn
              ? t.projects.alreadyCreated(t.areaFilter.options[draft.createdIn])
              : change.type === 'delete'
                ? t.projects.deleteFailed
                : t.toast.notSaved}
          </p>
        ) : null}
        <div className="dialog-form-actions">
          <button
            type="button"
            className="button button-secondary"
            disabled={save.isPending}
            onClick={() => {
              drop();
              onClose();
            }}
          >
            {t.projects.cancel}
          </button>
          <button
            type="submit"
            className={`button ${change.type === 'delete' ? 'project-danger' : 'button-primary'}`}
            disabled={save.isPending || invalid}
          >
            {change.type === 'delete' ? title : t.projects.save}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
