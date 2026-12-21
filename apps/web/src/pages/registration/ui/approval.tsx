import { useMutation, useQueryClient } from "@tanstack/react-query";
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
  const client = useQueryClient();
  const retry = useMutation({
    mutationFn: retryApproval,
    onSuccess: (profile) =>
      client.setQueryData(currentPlayerQuery.queryKey, profile),
  });
  const message =
    status === "rejected"
      ? "Your request was declined."
      : status === "suspended"
        ? "Your account is currently suspended."
        : status === "approved"
          ? "Your account has been approved. Continue to Uchiva."
          : "Your profile is awaiting the owner's approval.";
  return (
    <section className="panel mx-auto max-w-md space-y-4">
      <h1 className="text-xl font-semibold">Account approval</h1>
      <p role="status">{message}</p>
      <p className="text-muted-foreground">
        You can check the status again or contact Uchiva support for help.
      </p>
      {retry.error instanceof ApiError && retry.error.status === 401 ? (
        <p>Sign in again to check the latest approval status.</p>
      ) : (
        retry.error && <RequestError error={retry.error} />
      )}
      <button
        className="action w-full"
        type="button"
        onClick={() => retry.mutate()}
        disabled={retry.isPending}
      >
        {retry.isPending ? "Checking…" : "Check approval"}
      </button>
      <button
        className="w-full min-h-11 rounded-md border"
        type="button"
        onClick={signOut}
      >
        Sign out
      </button>
      <a className="block underline" href="/account/deletion">
        Delete account
      </a>
    </section>
  );
}
