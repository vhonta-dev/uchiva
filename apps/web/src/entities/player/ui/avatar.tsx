import { useState } from "react";
import type { Player } from "../model/player";

export function Avatar({
  player,
}: {
  player: Pick<Player, "displayName" | "avatarUrl">;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const initials = player.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <span aria-hidden="true" className="uchiva-avatar">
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
