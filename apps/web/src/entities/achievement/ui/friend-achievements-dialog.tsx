import { useQuery } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { useIntl } from "react-intl";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { friendAchievementsQuery } from "../api/achievement.queries";
import {
  type AchievementSport,
  achievementMessageIds,
  type FriendAchievement,
} from "../model/achievement";
import { AchievementBadge, AchievementGlyph } from "./achievement-badge";

export function FriendAchievementsContent({
  friendName,
  achievements,
  isPending,
  error,
  retry,
  onClose,
}: {
  friendName: string;
  achievements?: FriendAchievement[] | undefined;
  isPending: boolean;
  error: Error | null;
  retry?: (() => void) | undefined;
  onClose?: (() => void) | undefined;
}) {
  const intl = useIntl();
  const list = achievements ?? [];

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h2 className="text-lg font-semibold leading-snug wrap-anywhere">
            {intl.formatMessage(
              { id: "achievements.friend.dialogTitle" },
              { name: friendName },
            )}
          </h2>
          <p className="text-sm text-muted-foreground">
            {intl.formatMessage({ id: "achievements.friend.dialogSubtitle" })}
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            className="min-h-11 shrink-0 rounded-md border px-3 text-sm font-medium hover:bg-secondary"
            onClick={onClose}
          >
            {intl.formatMessage({ id: "achievements.friend.close" })}
          </button>
        )}
      </div>

      {isPending && (
        <Loading>
          {intl.formatMessage({ id: "achievements.friend.loading" })}
        </Loading>
      )}
      {error && <RequestError error={error} {...(retry ? { retry } : {})} />}
      {!isPending && !error && achievements && list.length === 0 && (
        <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
          {intl.formatMessage({ id: "achievements.friend.empty" })}
        </p>
      )}
      {list.length > 0 && (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {list.map((achievement) => {
            const { titleId, descriptionId, known } = achievementMessageIds(
              achievement.key,
            );
            const title = known
              ? intl.formatMessage({ id: titleId })
              : achievement.key;
            const description = known
              ? intl.formatMessage({ id: descriptionId })
              : undefined;
            return (
              <li
                key={achievement.key}
                data-friend-achievement-key={achievement.key}
                className="space-y-2 bg-card p-3.5"
              >
                <div className="flex items-center gap-2.5">
                  <AchievementGlyph
                    achievementKey={achievement.key}
                    unlocked={true}
                    className="size-9 rounded-lg"
                  />
                  <h3 className="min-w-0 flex-1 font-semibold leading-snug wrap-anywhere">
                    {title}
                  </h3>
                  <AchievementBadge
                    tier={achievement.currentTier}
                    className="shrink-0"
                  />
                </div>
                {description && (
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {description}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  {intl.formatMessage(
                    { id: "achievements.unlockedOn" },
                    {
                      date: intl.formatDate(new Date(achievement.unlockedAt), {
                        dateStyle: "medium",
                      }),
                    },
                  )}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export function FriendAchievementsDialog({
  viewerId,
  friend,
  sport = "table_tennis",
  onOpenChange,
}: {
  viewerId: string;
  friend: { id: string; displayName: string } | null;
  sport?: AchievementSport;
  onOpenChange: (open: boolean) => void;
}) {
  const intl = useIntl();
  const query = useQuery({
    ...friendAchievementsQuery(viewerId, friend?.id ?? "", sport),
    enabled: Boolean(friend),
  });

  return (
    <Dialog.Root open={Boolean(friend)} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px]" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-1/2 left-1/2 z-50 max-h-[85dvh] w-[calc(100%-1.5rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl border bg-card p-4 shadow-xl focus:outline-none sm:p-6"
        >
          {friend && (
            <>
              <Dialog.Title className="sr-only">
                {intl.formatMessage(
                  { id: "achievements.friend.dialogTitle" },
                  { name: friend.displayName },
                )}
              </Dialog.Title>
              <FriendAchievementsContent
                friendName={
                  query.data?.player.displayName ?? friend.displayName
                }
                achievements={query.data?.achievements}
                isPending={query.isPending}
                error={query.error}
                retry={() => void query.refetch()}
                onClose={() => onOpenChange(false)}
              />
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
