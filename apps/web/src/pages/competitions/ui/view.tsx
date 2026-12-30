import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useCallback } from "react";
import { useIntl } from "react-intl";
import { Link, useParams } from "react-router";
import {
  type Competition,
  CompetitionSnapshotPending,
  competitionQuery,
  refreshCompetition,
} from "@/entities/competition";
import { ApiError } from "@/shared/api/request";
import { Icon } from "@/shared/ui/icon";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { useCompetitionLive } from "../model/use-competition-live";

export function CompetitionView({
  viewerId,
  backTo,
  backLabel,
  compactBack = false,
  showHeaderRefresh = true,
  refreshEnded = false,
  children,
}: {
  viewerId: string;
  backTo: string;
  backLabel: string;
  compactBack?: boolean;
  showHeaderRefresh?: boolean;
  refreshEnded?: boolean;
  children: (
    competition: Competition,
    refresh: () => void,
    refreshing: boolean,
  ) => ReactNode;
}) {
  const intl = useIntl();
  const { id = "" } = useParams();
  const client = useQueryClient();
  const query = useQuery(competitionQuery(id, viewerId));
  const accessDenied =
    query.error instanceof ApiError &&
    [401, 403, 404].includes(query.error.status);
  const open = !accessDenied && query.data?.status === "open";
  const connected = useCompetitionLive(
    id,
    viewerId,
    open,
    refreshEnded && !accessDenied && query.data?.status === "ended",
  );
  const refresh = useCallback(
    () => void refreshCompetition(client, id, viewerId).catch(() => undefined),
    [client, id, viewerId],
  );
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4">
        <Link
          to={backTo}
          aria-label={compactBack ? backLabel : undefined}
          className={
            compactBack
              ? "inline-flex size-11 items-center justify-center rounded-md border text-2xl hover:bg-secondary"
              : "inline-flex min-h-11 items-center gap-2 font-medium hover:underline"
          }
        >
          {compactBack ? (
            <Icon name="back" />
          ) : (
            <>
              <Icon name="back" />
              {backLabel}
            </>
          )}
        </Link>
        {showHeaderRefresh && query.data && !accessDenied && (
          <button
            type="button"
            className="min-h-11 rounded-md px-3 font-medium hover:bg-secondary disabled:opacity-50"
            onClick={refresh}
            disabled={query.isFetching}
          >
            {intl.formatMessage({
              id: query.isFetching ? "app.refreshing" : "app.refresh",
            })}
          </button>
        )}
      </div>
      {query.isPending && (
        <Loading>
          {intl.formatMessage({ id: "competitions.loadingOne" })}
        </Loading>
      )}
      {query.error && !(query.error instanceof CompetitionSnapshotPending) && (
        <RequestError error={query.error} retry={refresh} />
      )}
      {open && !connected && (
        <p role="status" className="text-sm text-muted-foreground">
          {intl.formatMessage({ id: "competitions.checkingUpdates" })}
        </p>
      )}
      {!accessDenied &&
        query.data &&
        children(query.data, refresh, query.isFetching)}
    </section>
  );
}
