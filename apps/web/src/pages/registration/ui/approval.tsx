import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import {
  type ApprovalStatus,
  currentPlayerQuery,
  retryApproval,
} from "@/entities/player";
import { ApiError } from "@/shared/api/request";
import { RequestError } from "@/shared/ui/request-state";

export function Approval({
  status,
  signOut,
}: {
  status: ApprovalStatus;
  signOut: () => void;
}) {
  const intl = useIntl();
  const client = useQueryClient();
  const retry = useMutation({
    mutationFn: retryApproval,
    onSuccess: (profile) =>
      client.setQueryData(currentPlayerQuery.queryKey, profile),
  });
  const messageId =
    status === "rejected"
      ? "approval.status.rejected"
      : status === "suspended"
        ? "approval.status.suspended"
        : status === "approved"
          ? "approval.status.approved"
          : "approval.status.pending";
  return (
    <section className="panel mx-auto max-w-md space-y-4">
      <h1 className="text-xl font-semibold">
        {intl.formatMessage({ id: "approval.heading" })}
      </h1>
      <p role="status">{intl.formatMessage({ id: messageId })}</p>
      <p className="text-muted-foreground">
        {intl.formatMessage({ id: "approval.help" })}
      </p>
      {retry.error instanceof ApiError && retry.error.status === 401 ? (
        <p>{intl.formatMessage({ id: "approval.signInToCheck" })}</p>
      ) : (
        retry.error && <RequestError error={retry.error} />
      )}
      <button
        className="action w-full"
        type="button"
        onClick={() => retry.mutate()}
        disabled={retry.isPending}
      >
        {intl.formatMessage({
          id: retry.isPending ? "approval.checking" : "approval.check",
        })}
      </button>
      <button
        className="w-full min-h-11 rounded-md border"
        type="button"
        onClick={signOut}
      >
        {intl.formatMessage({ id: "app.signOut" })}
      </button>
      <a className="block underline" href="/account/deletion">
        {intl.formatMessage({ id: "app.deleteAccount" })}
      </a>
    </section>
  );
}
