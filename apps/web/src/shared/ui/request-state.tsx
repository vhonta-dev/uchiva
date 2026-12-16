import { ApiError } from "@/shared/api/request";

export function RequestError({
  error,
  retry,
  retryLabel = "Try again",
}: {
  error: Error;
  retry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="space-y-2 rounded-lg border border-red-300 bg-red-50 p-4 text-red-900"
    >
      <p>{error.message}</p>
      {error instanceof ApiError && error.status === 401 ? (
        <a href={window.location.href} className="action">
          Sign in again
        </a>
      ) : (
        retry && (
          <button type="button" className="action" onClick={retry}>
            {retryLabel}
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
