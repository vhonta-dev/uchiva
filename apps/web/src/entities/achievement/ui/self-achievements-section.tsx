import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { cn } from "@/shared/lib/utils";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { selfAchievementsQuery } from "../api/achievement.queries";
import {
  type AchievementSport,
  achievementMessageIds,
  achievementProgressPercent,
  nextTierSpec,
  type SelfAchievement,
  tierMessageId,
} from "../model/achievement";
import { AchievementBadge, AchievementGlyph } from "./achievement-badge";

function SelfAchievementCard({
  achievement,
}: {
  achievement: SelfAchievement;
}) {
  const intl = useIntl();
  const { titleId, descriptionId, known } = achievementMessageIds(
    achievement.key,
  );
  const title = known ? intl.formatMessage({ id: titleId }) : achievement.key;
  const description = known
    ? intl.formatMessage({ id: descriptionId })
    : undefined;
  const unlocked = achievement.currentTier !== null;
  const next = nextTierSpec(achievement);
  const percent = achievementProgressPercent(
    achievement.progress,
    achievement.nextThreshold,
    achievement.currentTier,
  );
  const latestUnlock = achievement.unlocks.at(-1);
  const maxForAria =
    achievement.nextThreshold ??
    achievement.tiers.at(-1)?.threshold ??
    Math.max(1, achievement.progress);

  let progressCaption: string;
  if (achievement.nextThreshold === null && unlocked) {
    progressCaption = intl.formatMessage(
      { id: "achievements.progress.completed" },
      { progress: intl.formatNumber(achievement.progress) },
    );
  } else if (next && achievement.progression === "tiered") {
    progressCaption = intl.formatMessage(
      { id: "achievements.progress.towardTier" },
      {
        progress: intl.formatNumber(achievement.progress),
        target: intl.formatNumber(next.threshold),
        tier: intl.formatMessage({ id: tierMessageId(next.tier) }),
      },
    );
  } else {
    progressCaption = intl.formatMessage(
      { id: "achievements.progress.count" },
      {
        progress: intl.formatNumber(achievement.progress),
        target: intl.formatNumber(achievement.nextThreshold ?? 1),
      },
    );
  }

  return (
    <li
      data-achievement-key={achievement.key}
      data-unlocked={unlocked ? "true" : "false"}
      className={cn(
        "flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors sm:p-4",
        unlocked ? "border-border bg-card" : "border-border/70 bg-card/70",
      )}
    >
      <div className="space-y-2">
        <div className="flex items-center gap-2.5">
          <AchievementGlyph
            achievementKey={achievement.key}
            unlocked={unlocked}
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
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="tabular-nums">{progressCaption}</span>
          {latestUnlock && (
            <span>
              {intl.formatMessage(
                { id: "achievements.unlockedOn" },
                {
                  date: intl.formatDate(new Date(latestUnlock.unlockedAt), {
                    dateStyle: "medium",
                  }),
                },
              )}
            </span>
          )}
        </div>
        <div
          role="progressbar"
          aria-label={title}
          aria-valuemin={0}
          aria-valuemax={maxForAria}
          aria-valuenow={Math.min(achievement.progress, maxForAria)}
          className="h-2 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width]",
              unlocked ? "bg-primary" : "bg-muted-foreground/45",
            )}
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>
    </li>
  );
}

export function SelfAchievementsView({
  achievements,
  isPending,
  error,
  retry,
}: {
  achievements?: SelfAchievement[] | undefined;
  isPending: boolean;
  error: Error | null;
  retry?: (() => void) | undefined;
}) {
  const intl = useIntl();
  const list = achievements ?? [];
  const unlockedCount = list.filter((item) => item.currentTier !== null).length;

  return (
    <section
      className="space-y-3"
      aria-label={intl.formatMessage({ id: "achievements.sectionHeading" })}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-muted-foreground">
          {intl.formatMessage({ id: "achievements.sectionHeading" })}
        </h2>
        {achievements && list.length > 0 && (
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
            {intl.formatMessage(
              { id: "achievements.unlockedSummary" },
              {
                unlocked: intl.formatNumber(unlockedCount),
                total: intl.formatNumber(list.length),
              },
            )}
          </span>
        )}
      </div>

      {isPending && (
        <div className="panel">
          <Loading>
            {intl.formatMessage({ id: "achievements.loading" })}
          </Loading>
        </div>
      )}
      {error && (
        <div className="panel">
          <RequestError error={error} {...(retry ? { retry } : {})} />
        </div>
      )}
      {!isPending && !error && achievements && list.length === 0 && (
        <div className="panel">
          <p className="text-muted-foreground">
            {intl.formatMessage({ id: "achievements.emptySelf" })}
          </p>
        </div>
      )}
      {list.length > 0 && (
        <ul className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
          {list.map((achievement) => (
            <SelfAchievementCard
              key={achievement.key}
              achievement={achievement}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

export function SelfAchievementsSection({
  viewerId,
  sport = "table_tennis",
}: {
  viewerId: string;
  sport?: AchievementSport;
}) {
  const query = useQuery(selfAchievementsQuery(viewerId, sport));
  return (
    <SelfAchievementsView
      achievements={query.data?.achievements}
      isPending={query.isPending}
      error={query.error}
      retry={() => void query.refetch()}
    />
  );
}
