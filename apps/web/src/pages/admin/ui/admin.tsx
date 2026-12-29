import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ApprovalStatus } from "@/entities/player";
import { ApiError } from "@/shared/api/request";
import { Loading, RequestError } from "@/shared/ui/request-state";
import {
  type ApprovalAccount,
  decideApproval,
  linkVerifiedAccount,
} from "../api/admin.client";
import { adminAccountsQuery } from "../api/admin.queries";

type AdminSort =
  | "status-approved-newest"
  | "status-approved-oldest"
  | "status-rejected-newest"
  | "status-rejected-oldest"
  | "date-newest"
  | "date-oldest";

const approvedFirstRank: Record<ApprovalStatus, number> = {
  pending: 0,
  approved: 1,
  rejected: 2,
  suspended: 3,
};

const rejectedFirstRank: Record<ApprovalStatus, number> = {
  pending: 0,
  rejected: 1,
  suspended: 2,
  approved: 3,
};

function compareRegistrationDate(
  a: ApprovalAccount,
  b: ApprovalAccount,
  direction: "desc" | "asc",
) {
  if (!a.createdAt || !b.createdAt) {
    return (
      Number(Boolean(b.createdAt)) - Number(Boolean(a.createdAt)) ||
      a.id.localeCompare(b.id)
    );
  }
  const aTime = Date.parse(a.createdAt);
  const bTime = Date.parse(b.createdAt);
  const diff =
    Number.isFinite(aTime) && Number.isFinite(bTime)
      ? aTime - bTime
      : a.createdAt.localeCompare(b.createdAt);
  if (diff !== 0) return direction === "desc" ? -diff : diff;
  return a.id.localeCompare(b.id);
}

function sortAccounts(players: readonly ApprovalAccount[], sort: AdminSort) {
  return [...players].sort((a, b) => {
    switch (sort) {
      case "status-approved-newest": {
        const rank =
          approvedFirstRank[a.approvalStatus] -
          approvedFirstRank[b.approvalStatus];
        return rank !== 0 ? rank : compareRegistrationDate(a, b, "desc");
      }
      case "status-approved-oldest": {
        const rank =
          approvedFirstRank[a.approvalStatus] -
          approvedFirstRank[b.approvalStatus];
        return rank !== 0 ? rank : compareRegistrationDate(a, b, "asc");
      }
      case "status-rejected-newest": {
        const rank =
          rejectedFirstRank[a.approvalStatus] -
          rejectedFirstRank[b.approvalStatus];
        return rank !== 0 ? rank : compareRegistrationDate(a, b, "desc");
      }
      case "status-rejected-oldest": {
        const rank =
          rejectedFirstRank[a.approvalStatus] -
          rejectedFirstRank[b.approvalStatus];
        return rank !== 0 ? rank : compareRegistrationDate(a, b, "asc");
      }
      case "date-newest":
        return compareRegistrationDate(a, b, "desc");
      default:
        return compareRegistrationDate(a, b, "asc");
    }
  });
}

function formatRegistrationDate(createdAt: string) {
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return createdAt;
  return parsed.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function AdminPage() {
  const client = useQueryClient();
  const accounts = useQuery(adminAccountsQuery);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<AdminSort>("status-approved-newest");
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
  const normalizedQuery = query.trim().normalize("NFC").toLowerCase();
  const filteredAccounts = normalizedQuery
    ? accounts.data.players.filter((account) =>
        [account.displayName, account.email, account.approvalStatus].some(
          (value) =>
            value.normalize("NFC").toLowerCase().includes(normalizedQuery),
        ),
      )
    : accounts.data.players;
  const visibleAccounts = sortAccounts(filteredAccounts, sort);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Account administration</h1>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="field">
          Search players
          <input
            type="search"
            placeholder="Name, email, or status"
            value={query}
            maxLength={160}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="field">
          Sort by
          <select
            value={sort}
            onChange={(event) =>
              setSort(event.currentTarget.value as AdminSort)
            }
          >
            <option value="status-approved-newest">
              Status (approved first), newest first
            </option>
            <option value="status-approved-oldest">
              Status (approved first), oldest first
            </option>
            <option value="status-rejected-newest">
              Status (rejected first), newest first
            </option>
            <option value="status-rejected-oldest">
              Status (rejected first), oldest first
            </option>
            <option value="date-newest">
              Registration date (newest first)
            </option>
            <option value="date-oldest">
              Registration date (oldest first)
            </option>
          </select>
        </label>
      </div>
      {decision.error && <RequestError error={decision.error} />}
      {linking.error && <RequestError error={linking.error} />}
      {visibleAccounts.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          No matching accounts.
        </p>
      ) : (
        visibleAccounts.map((account) => (
          <article key={account.id} className="panel space-y-3">
            <div className="flex flex-wrap justify-between gap-2">
              <h2 className="font-semibold">{account.displayName}</h2>
              <span className="capitalize">{account.approvalStatus}</span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
              <p className="break-all">{account.email}</p>
              {account.createdAt && (
                <time dateTime={account.createdAt}>
                  Registered {formatRegistrationDate(account.createdAt)}
                </time>
              )}
            </div>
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
                  Use the Firebase UID from the verified account after
                  confirming ownership of this original Uchiva profile.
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
                  I have independently verified ownership of the original
                  account.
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
        ))
      )}
    </section>
  );
}
