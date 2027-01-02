import { useIntl } from "react-intl";
import { cn } from "@/shared/lib/utils";
import { type AchievementTier, tierMessageId } from "../model/achievement";

const tierStyles: Record<AchievementTier | "locked", string> = {
  bronze:
    "border-amber-700/35 bg-amber-100/80 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200",
  silver:
    "border-slate-400/50 bg-slate-100 text-slate-900 dark:border-slate-400/40 dark:bg-slate-800/80 dark:text-slate-100",
  gold: "border-yellow-500/55 bg-yellow-100/90 text-yellow-950 dark:border-yellow-400/45 dark:bg-yellow-950/65 dark:text-yellow-200",
  milestone:
    "border-emerald-600/40 bg-emerald-100/85 text-emerald-950 dark:border-emerald-400/40 dark:bg-emerald-950/60 dark:text-emerald-200",
  locked: "border-border bg-secondary/70 text-muted-foreground",
};

const iconPaths: Record<string, string> = {
  comeback_kid: "M4 17l5-5 4 4 7-9M15 7h5v5",
  nerves_of_steel: "M13 2L4 14h7l-1 8 9-12h-7l1-8Z",
  wall_of_defense: "M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6l7-3Z",
  unstoppable_run:
    "M12 3c2 3 5 4.5 5 8.5a5 5 0 1 1-10 0c0-2 1-3.8 2.5-5 0 1.8.8 2.8 2 3.2-.5-2.2-.3-4.6.5-6.7Z",
  dominant_victory: "M4 17l2-9 4 4 2-6 2 6 4-4 2 9H4Z",
  clean_sheet:
    "M12 3l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.4 6.7 19.1l1-5.8-4.2-4.1 5.9-.9L12 3Z",
};

const fallbackPath =
  "M12 3l2.6 5.3 5.9.9-4.2 4.1 1 5.8L12 16.4 6.7 19.1l1-5.8-4.2-4.1 5.9-.9L12 3Z";

export function AchievementGlyph({
  achievementKey,
  unlocked,
  className,
}: {
  achievementKey: string;
  unlocked: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-10 shrink-0 items-center justify-center rounded-xl border",
        unlocked
          ? "border-primary/25 bg-primary/10 text-primary"
          : "border-border bg-secondary/70 text-muted-foreground",
        className,
      )}
    >
      <svg
        aria-hidden="true"
        focusable="false"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="size-5"
      >
        <path d={iconPaths[achievementKey] ?? fallbackPath} />
      </svg>
    </span>
  );
}

export function AchievementBadge({
  tier,
  className,
}: {
  tier: AchievementTier | null;
  className?: string;
}) {
  const intl = useIntl();
  const styleKey = tier ?? "locked";
  return (
    <span
      data-tier={styleKey}
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide",
        tierStyles[styleKey],
        className,
      )}
    >
      {intl.formatMessage({ id: tierMessageId(tier) })}
    </span>
  );
}
