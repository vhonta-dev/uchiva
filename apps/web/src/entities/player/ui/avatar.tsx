import { useState } from "react";
import type { Player } from "../model/player";

export function Avatar({
  player,
  guest = false,
}: {
  player: Pick<Player, "displayName" | "avatarUrl"> & { role?: string };
  guest?: boolean;
}) {
  const isGuest = guest || player.role === "guest";
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const initials = player.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={
        isGuest
          ? "uchiva-avatar border border-dashed border-muted-foreground/60 bg-transparent text-muted-foreground"
          : "uchiva-avatar"
      }
    >
      {player.avatarUrl && player.avatarUrl !== failedUrl ? (
        <img
          src={player.avatarUrl}
          alt=""
          onError={() => setFailedUrl(player.avatarUrl ?? null)}
        />
      ) : (
        initials
      )}
    </span>
  );
}
