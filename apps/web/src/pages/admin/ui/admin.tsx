import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "@/shared/api/request";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { decideApproval, linkVerifiedAccount } from "../api/admin.client";
import { adminAccountsQuery } from "../api/admin.queries";

export function AdminPage() {
  const client = useQueryClient();
  const accounts = useQuery(adminAccountsQuery);
  const [uid, setUid] = useState("");
  const [linkId, setLinkId] = useState<string>();
  const [ownership, setOwnership] = useState(false);
  const decision = useMutation({
    mutationFn: ({
      id,
      status,
    }: {
      id: string;
      status: "approved" | "rejected" | "suspended";
    }) => decideApproval(id, status),
    onSuccess: () =>
      client.invalidateQueries({ queryKey: adminAccountsQuery.queryKey }),
  });
  const linking = useMutation({
    mutationFn: ({ id, uid }: { id: string; uid: string }) =>
      linkVerifiedAccount(id, uid),
    onSuccess: async () => {
      setLinkId(undefined);
      setUid("");
      setOwnership(false);
      await client.invalidateQueries({ queryKey: adminAccountsQuery.queryKey });
    },
  });
  if (accounts.isPending) return <Loading>Loading account requests…</Loading>;
  if (accounts.error instanceof ApiError && accounts.error.status === 403)
    return <p>Only the Uchiva owner can manage approval requests.</p>;
  if (accounts.error)
    return (
      <RequestError
        error={accounts.error}
        retry={() => void accounts.refetch()}
      />
    );
  const busy = decision.isPending || linking.isPending;
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Account administration</h1>
      {decision.error && <RequestError error={decision.error} />}
      {linking.error && <RequestError error={linking.error} />}
      {accounts.data.players.map((account) => (
        <article key={account.id} className="panel space-y-3">
          <div className="flex flex-wrap justify-between gap-2">
            <h2 className="font-semibold">{account.displayName}</h2>
            <span className="capitalize">{account.approvalStatus}</span>
          </div>
          <p className="break-all text-sm text-muted-foreground">
            {account.email}
          </p>
          <div className="flex flex-wrap gap-2">
            {account.approvalStatus !== "approved" && (
              <button
                className="action"
                type="button"
                disabled={busy}
                onClick={() =>
                  decision.mutate({ id: account.id, status: "approved" })
                }
              >
                Approve
              </button>
            )}
            {account.approvalStatus === "pending" && (
              <button
                className="action"
                type="button"
                disabled={busy}
                onClick={() =>
                  decision.mutate({ id: account.id, status: "rejected" })
                }
              >
                Reject
              </button>
            )}
            {account.approvalStatus === "approved" && (
              <button
                className="action"
                type="button"
                disabled={busy}
                onClick={() =>
                  decision.mutate({ id: account.id, status: "suspended" })
                }
              >
                Suspend
              </button>
            )}
            {!account.linked && (
              <button
                className="action"
                type="button"
                disabled={busy}
                onClick={() => {
                  setLinkId(account.id);
                  setUid("");
                  setOwnership(false);
                }}
              >
                Link verified identity
              </button>
            )}
          </div>
          {linkId === account.id && (
            <form
              className="space-y-3"
              onSubmit={(event) => {
                event.preventDefault();
                if (ownership && uid.trim())
                  linking.mutate({ id: account.id, uid: uid.trim() });
              }}
            >
              <p>
                Use the Firebase UID from the verified account after confirming
                ownership of this original Uchiva profile.
              </p>
              <label className="field">
                Firebase UID
                <input
                  required
                  maxLength={128}
                  value={uid}
                  onChange={(event) => setUid(event.target.value)}
                />
              </label>
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  checked={ownership}
                  onChange={(event) => setOwnership(event.target.checked)}
                />
                I have independently verified ownership of the original account.
              </label>
              <button
                className="action"
                type="submit"
                disabled={busy || !ownership || !uid.trim()}
              >
                Link identity
              </button>
            </form>
          )}
        </article>
      ))}
    </section>
  );
}
