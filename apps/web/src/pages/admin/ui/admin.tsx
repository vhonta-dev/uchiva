import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";
import type { ApprovalStatus } from "@/entities/player";
import { ApiError } from "@/shared/api/request";
import { formatMediumDate } from "@/shared/i18n";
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

const approvalStatusMessageId: Record<ApprovalStatus, string> = {
  pending: "admin.status.pending",
  approved: "admin.status.approved",
  rejected: "admin.status.rejected",
  suspended: "admin.status.suspended",
};

export function AdminPage() {
  const intl = useIntl();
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
  if (accounts.isPending)
    return <Loading>{intl.formatMessage({ id: "admin.loading" })}</Loading>;
  if (accounts.error instanceof ApiError && accounts.error.status === 403)
    return <p>{intl.formatMessage({ id: "admin.ownerOnly" })}</p>;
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
    ? accounts.data.players.filter((account) => {
        const localizedStatus = intl.formatMessage({
          id: approvalStatusMessageId[account.approvalStatus],
        });
        return [
          account.displayName,
          account.email,
          account.approvalStatus,
          localizedStatus,
        ].some((value) =>
          value.normalize("NFC").toLowerCase().includes(normalizedQuery),
        );
      })
    : accounts.data.players;
  const visibleAccounts = sortAccounts(filteredAccounts, sort);
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">
        {intl.formatMessage({ id: "admin.heading" })}
      </h1>
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <label className="field">
          {intl.formatMessage({ id: "admin.searchLabel" })}
          <input
            type="search"
            placeholder={intl.formatMessage({ id: "admin.searchPlaceholder" })}
            value={query}
            maxLength={160}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <label className="field">
          {intl.formatMessage({ id: "admin.sortLabel" })}
          <select
            value={sort}
            onChange={(event) =>
              setSort(event.currentTarget.value as AdminSort)
            }
          >
            <option value="status-approved-newest">
              {intl.formatMessage({ id: "admin.sort.statusApprovedNewest" })}
            </option>
            <option value="status-approved-oldest">
              {intl.formatMessage({ id: "admin.sort.statusApprovedOldest" })}
            </option>
            <option value="status-rejected-newest">
              {intl.formatMessage({ id: "admin.sort.statusRejectedNewest" })}
            </option>
            <option value="status-rejected-oldest">
              {intl.formatMessage({ id: "admin.sort.statusRejectedOldest" })}
            </option>
            <option value="date-newest">
              {intl.formatMessage({ id: "admin.sort.dateNewest" })}
            </option>
            <option value="date-oldest">
              {intl.formatMessage({ id: "admin.sort.dateOldest" })}
            </option>
          </select>
        </label>
      </div>
      {decision.error && <RequestError error={decision.error} />}
      {linking.error && <RequestError error={linking.error} />}
      {visibleAccounts.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {intl.formatMessage({ id: "admin.empty" })}
        </p>
      ) : (
        visibleAccounts.map((account) => (
          <article key={account.id} className="panel space-y-3">
            <div className="flex flex-wrap justify-between gap-2">
              <h2 className="font-semibold">{account.displayName}</h2>
              <span>
                {intl.formatMessage({
                  id: approvalStatusMessageId[account.approvalStatus],
                })}
              </span>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-sm text-muted-foreground">
              <p className="break-all">{account.email}</p>
              {account.createdAt && (
                <time dateTime={account.createdAt}>
                  {intl.formatMessage(
                    { id: "admin.registeredOn" },
                    { date: formatMediumDate(intl, account.createdAt) },
                  )}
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
                  {intl.formatMessage({ id: "admin.approve" })}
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
                  {intl.formatMessage({ id: "admin.reject" })}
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
                  {intl.formatMessage({ id: "admin.suspend" })}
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
                  {intl.formatMessage({ id: "admin.linkVerified" })}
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
                <p>{intl.formatMessage({ id: "admin.linkHelp" })}</p>
                <label className="field">
                  {intl.formatMessage({ id: "admin.firebaseUid" })}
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
                  {intl.formatMessage({ id: "admin.ownershipConfirm" })}
                </label>
                <button
                  className="action"
                  type="submit"
                  disabled={busy || !ownership || !uid.trim()}
                >
                  {intl.formatMessage({ id: "admin.linkSubmit" })}
                </button>
              </form>
            )}
          </article>
        ))
      )}
    </section>
  );
}
