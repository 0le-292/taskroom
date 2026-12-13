import { useMutation, useQuery } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';

import { ActionSheet } from '@/components/ActionSheet';
import { DialogShell } from '@/components/DialogShell';
import { Icon } from '@/components/Icon';
import { Menu, MenuItem } from '@/components/Menu';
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
  projectsQuery,
  updateProject,
  type Area,
  type Project,
} from '@/lib/tasks';

import { queryClient } from './queryClient';

type ProjectAction = 'rename' | 'changeColor' | 'delete';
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
      <MenuItem icon={icon} label={label} onSelect={() => select(action)} />
    ) : (
      <button type="button" className="menu-item" onClick={() => select(action)}>
        {icon}
        {label}
      </button>
    );
  }

  return (
    <>
      {choice('rename', <Icon name="pencil" />)}
      {choice('changeColor', <Icon name="palette" />)}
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

export function ProjectDialog({
  change,
  onClose,
}: {
  change: ProjectChange;
  onClose: () => void;
}): React.JSX.Element {
  const project = change.type === 'create' ? undefined : change.project;
  const [id] = useState(() => project?.id ?? newTaskId());
  const [name, setName] = useState(project?.name ?? '');
  const [area, setArea] = useState<Area | ''>('');
  const [color, setColor] = useState(project?.color);
  const titleId = useId();
  const nameErrorId = useId();
  const title = t.projects[change.type];
  const trimmedName = name.trim();
  const nameTooLong = Array.from(trimmedName).length > PROJECT_NAME_MAX_LENGTH;
  const save = useMutation({
    mutationFn: async () => {
      switch (change.type) {
        case 'create':
          if (area !== '') await createProject(id, trimmedName, area);
          break;
        case 'rename':
          await updateProject(id, { name: trimmedName });
          break;
        case 'changeColor':
          if (color !== undefined) await updateProject(id, { color });
          break;
        case 'delete':
          await deleteProject(id);
          break;
      }
    },
    onError: (error) => {
      if (error instanceof ProjectAlreadyCreatedError) {
        setArea(error.area);
        void queryClient.invalidateQueries({ queryKey: projectsQuery.queryKey });
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: projectsQuery.queryKey });
      onClose();
    },
  });
  const invalid =
    (change.type === 'create' && area === '') ||
    ((change.type === 'create' || change.type === 'rename') && (!trimmedName || nameTooLong));

  return (
    <DialogShell
      title={title}
      titleId={titleId}
      testid="project-dialog"
      onClose={() => {
        if (!save.isPending) onClose();
      }}
    >
      <form
        className="project-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!invalid && !save.isPending) save.mutate();
        }}
      >
        {change.type === 'create' || change.type === 'rename' ? (
          <label className="field">
            <span className="field-label">{t.projects.name}</span>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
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
                  onChange={() => setArea(option)}
                  disabled={save.isPending}
                />
                <span className="color-dot" aria-hidden="true" />
                {t.areaFilter.options[option]}
              </label>
            ))}
          </fieldset>
        ) : null}
        {change.type === 'changeColor' ? (
          <fieldset className="project-options project-colors">
            <legend className="field-label">{t.projects.color}</legend>
            {PROJECT_COLORS.map((option) => (
              <label className="project-option" key={option}>
                <input
                  type="radio"
                  name="color"
                  checked={color === option}
                  onChange={() => setColor(option)}
                  disabled={save.isPending}
                />
                <span
                  className="color-dot"
                  style={{ backgroundColor: `var(--project-${option})` }}
                  aria-hidden="true"
                />
                {t.projects.colors[option]}
              </label>
            ))}
          </fieldset>
        ) : null}
        {change.type === 'delete' ? <p>{t.projects.deletePrompt(change.project.name)}</p> : null}
        {save.isError ? (
          <p className="field-error" role="alert">
            {save.error instanceof ProjectAlreadyCreatedError
              ? t.projects.alreadyCreated(t.areaFilter.options[save.error.area])
              : change.type === 'delete'
                ? t.projects.deleteFailed
                : t.toast.notSaved}
          </p>
        ) : null}
        <div className="project-form-actions">
          <button type="button" className="button" disabled={save.isPending} onClick={onClose}>
            {t.projects.cancel}
          </button>
          <button
            type="submit"
            className={`button ${change.type === 'delete' ? 'project-danger' : 'project-secondary'}`}
            disabled={save.isPending || invalid}
          >
            {change.type === 'delete' || change.type === 'create' ? title : t.projects.save}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
