import { request } from "@/shared/api/request";

export type Relationship = {
  playerId: string;
  displayName: string;
  status: "incoming" | "outgoing" | "friends";
};

export function fetchFriendships(signal: AbortSignal) {
  return request<{ relationships: Relationship[] }>("me/friendships", {
    signal,
  });
}

export function updateFriendship({
  playerId,
  action,
}: {
  playerId: string;
  action: "request" | "accept";
}) {
  return request<Relationship>(
    `me/friendships/${encodeURIComponent(playerId)}/${action}`,
    { body: {} },
  );
}
