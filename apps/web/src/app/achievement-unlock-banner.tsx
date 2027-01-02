import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { useIntl } from "react-intl";
import { useLocation } from "react-router";
import {
  AchievementBadge,
  AchievementGlyph,
  achievementMessageIds,
  acknowledgeAchievementUnlock,
  selfAchievementsQuery,
  tierMessageId,
  type UnacknowledgedAchievementUnlock,
  unacknowledgedAchievementsQuery,
} from "@/entities/achievement";
import { ApiError } from "@/shared/api/request";
import { useCourtsideLockActive } from "@/shared/lib/courtside-lock";
import { RequestError } from "@/shared/ui/request-state";

export function AchievementUnlockBannerView({
  unlock,
  remainingCount = 0,
  busy = false,
  error = null,
  onDismiss,
}: {
  unlock: UnacknowledgedAchievementUnlock;
  remainingCount?: number;
  busy?: boolean;
  error?: Error | null;
  onDismiss: (id: string) => void;
}) {
  const intl = useIntl();
  const { titleId, known } = achievementMessageIds(unlock.achievementKey);
  const achievementName = known
    ? intl.formatMessage({ id: titleId })
    : unlock.achievementKey;
  const tierLabel = intl.formatMessage({ id: tierMessageId(unlock.tier) });
  const message =
    unlock.tier === "milestone"
      ? intl.formatMessage(
          { id: "achievements.banner.messageMilestone" },
          { achievement: <strong>{achievementName}</strong> },
        )
      : intl.formatMessage(
          { id: "achievements.banner.messageTiered" },
          {
            achievement: <strong>{achievementName}</strong>,
            tier: tierLabel,
          },
        );

  return (
    <aside
      aria-label={intl.formatMessage({ id: "achievements.banner.aria" })}
      data-achievement-unlock-id={unlock.id}
      className="panel mb-4 flex flex-col gap-3 border-primary/35 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex min-w-0 items-start gap-3 sm:items-center">
        <AchievementGlyph
          achievementKey={unlock.achievementKey}
          unlocked={true}
          className="size-9 rounded-lg sm:size-10 sm:rounded-xl"
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p
            className="min-w-0 text-sm leading-snug wrap-anywhere sm:text-base"
            role="status"
          >
            {message}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <AchievementBadge tier={unlock.tier} />
            {remainingCount > 0 && (
              <span className="text-xs font-medium text-muted-foreground">
                {intl.formatMessage(
                  { id: "achievements.banner.more" },
                  { count: intl.formatNumber(remainingCount) },
                )}
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          className="min-h-11 w-full rounded-md border px-3.5 text-sm font-medium hover:bg-secondary disabled:opacity-50 sm:w-auto"
          aria-label={intl.formatMessage(
            { id: "achievements.banner.dismissAria" },
            { achievement: achievementName },
          )}
          disabled={busy}
          onClick={() => onDismiss(unlock.id)}
        >
          {intl.formatMessage({ id: "achievements.banner.dismiss" })}
        </button>
      </div>
      {error && <RequestError error={error} />}
    </aside>
  );
}

export function AchievementUnlockBanner({
  viewerId,
  suppressed,
}: {
  viewerId: string;
  suppressed?: boolean;
}) {
  const client = useQueryClient();
  const { pathname } = useLocation();
  const courtsideLocked = useCourtsideLockActive();
  const isSuppressed = suppressed ?? courtsideLocked;
  const options = unacknowledgedAchievementsQuery(viewerId);
  const query = useQuery({ ...options, enabled: !isSuppressed });

  useEffect(() => {
    if (isSuppressed || !pathname) return;
    void client.invalidateQueries({
      queryKey: options.queryKey,
      exact: true,
    });
  }, [client, isSuppressed, options.queryKey, pathname]);

  const acknowledge = useMutation({
    mutationFn: acknowledgeAchievementUnlock,
    onMutate: async (id) => {
      await client.cancelQueries({ queryKey: options.queryKey, exact: true });
      const previous = client.getQueryData(options.queryKey);
      client.setQueryData(
        options.queryKey,
        (current) =>
          current && {
            unlocks: current.unlocks.filter((item) => item.id !== id),
          },
      );
      return { previous };
    },
    onError: (error, id, context) => {
      if (error instanceof ApiError && error.status === 404) {
        client.setQueryData(
          options.queryKey,
          (current) =>
            current && {
              unlocks: current.unlocks.filter((item) => item.id !== id),
            },
        );
        return;
      }
      if (context?.previous) {
        client.setQueryData(options.queryKey, context.previous);
      }
    },
    onSettled: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: options.queryKey, exact: true }),
        client.invalidateQueries({
          queryKey: selfAchievementsQuery(viewerId).queryKey,
          exact: true,
        }),
      ]);
    },
  });

  if (isSuppressed) return null;
  const unlocks = query.data?.unlocks ?? [];
  const unlock = unlocks[0];
  if (!unlock) return null;

  const dismissError =
    acknowledge.variables === unlock.id &&
    acknowledge.error &&
    !(acknowledge.error instanceof ApiError && acknowledge.error.status === 404)
      ? acknowledge.error
      : null;

  return (
    <AchievementUnlockBannerView
      unlock={unlock}
      remainingCount={Math.max(0, unlocks.length - 1)}
      busy={acknowledge.isPending}
      error={dismissError}
      onDismiss={(id) => acknowledge.mutate(id)}
    />
  );
}
