import { Icon } from './Icon';

/** Project identity comes from the nearest data-project-color. */
export function ProjectSymbol(): React.JSX.Element {
  return (
    <span className="project-symbol" aria-hidden="true">
      <Icon name="folder" />
    </span>
  );
}
