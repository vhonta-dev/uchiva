import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { avatarQuery } from "../api/avatar.queries";
import { friendshipsQuery } from "../api/friendship.queries";
import { currentPlayerQuery } from "../api/player.queries";
import type { Player } from "../model/player";

export function Avatar({
  player,
  guest = false,
  size = "md",
  className = "",
}: {
  player: Pick<Player, "displayName"> & { id?: string; role?: string };
  guest?: boolean;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const isGuest = guest || player.role === "guest";
  const viewer = useQuery({ ...currentPlayerQuery, enabled: false });
  const viewerId = viewer.isSuccess ? (viewer.data.player?.id ?? "") : "";
  const playerId = player.id ?? "";
  const friendships = useQuery({
    ...friendshipsQuery(viewerId),
    enabled: Boolean(viewerId && playerId && viewerId !== playerId && !isGuest),
  });
  const eligible = Boolean(
    viewerId &&
      playerId &&
      !isGuest &&
      (viewerId === playerId ||
        (friendships.isSuccess &&
          friendships.data.relationships.some(
            ({ playerId: friend, status }) =>
              friend === playerId && status === "friends",
          ))),
  );
  const image = useQuery({
    ...avatarQuery(eligible ? viewerId : "", eligible ? playerId : ""),
    enabled: eligible,
  });
  const blob = eligible && image.isSuccess ? image.data : undefined;
  const [photo, setPhoto] = useState<{ blob: Blob; url: string }>();
  const [failedUrl, setFailedUrl] = useState<string>();
  useEffect(() => {
    if (!blob) {
      setPhoto(undefined);
      return;
    }
    const url = URL.createObjectURL(blob);
    setPhoto({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  const url =
    blob && photo?.blob === blob && photo.url !== failedUrl
      ? photo.url
      : undefined;

  const initials = player.displayName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();
  const sizeClass =
    size === "lg"
      ? "uchiva-avatar-lg"
      : size === "sm"
        ? "uchiva-avatar-sm"
        : "";
  return (
    <span
      aria-hidden="true"
      className={`${
        isGuest
          ? "uchiva-avatar border border-dashed border-muted-foreground/60 bg-transparent text-muted-foreground"
          : "uchiva-avatar"
      } ${sizeClass} ${className}`.trim()}
    >
      {url ? (
        <img src={url} alt="" onError={() => setFailedUrl(url)} />
      ) : (
        initials
      )}
    </span>
  );
}
