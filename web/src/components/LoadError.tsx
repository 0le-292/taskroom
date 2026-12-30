import { t } from '@/i18n/en';

/** Ladefehler mit „Try again“. */
export function LoadError({
  message,
  className,
  retry,
}: {
  message: string;
  className: string;
  retry: () => void;
}): React.JSX.Element {
  return (
    <div className={className} role="alert">
      <p>{message}</p>
      <button type="button" className="button button-secondary" onClick={retry}>
        {t.inbox.retry}
      </button>
    </div>
  );
}
