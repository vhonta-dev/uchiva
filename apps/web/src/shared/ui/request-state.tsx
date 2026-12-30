import { useIntl } from "react-intl";
import { ApiError } from "@/shared/api/request";
import { formatLocalizedError } from "@/shared/i18n";

export function RequestError({
  error,
  retry,
  retryLabel,
}: {
  error: Error;
  retry?: () => void;
  retryLabel?: string;
}) {
  const intl = useIntl();
  return (
    <div
      role="alert"
      className="space-y-2 rounded-lg border border-red-300 bg-red-50 p-4 text-red-900"
    >
      <p>{formatLocalizedError(intl, error)}</p>
      {error instanceof ApiError && error.status === 401 ? (
        <a href={window.location.href} className="action">
          {intl.formatMessage({ id: "app.signInAgain" })}
        </a>
      ) : (
        retry && (
          <button type="button" className="action" onClick={retry}>
            {retryLabel ?? intl.formatMessage({ id: "app.retry" })}
          </button>
        )
      )}
    </div>
  );
}

export function Loading({ children }: { children: string }) {
  return (
    <p role="status" className="text-muted-foreground">
      {children}
    </p>
  );
}
