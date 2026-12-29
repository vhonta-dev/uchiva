import { queryOptions } from "@tanstack/react-query";
import { fetchAvatar } from "./avatar.client";

export const avatarQuery = (viewerId: string, playerId: string) =>
  queryOptions({
    queryKey: ["avatar", viewerId, playerId],
    queryFn: ({ signal }) => fetchAvatar(playerId, signal),
    gcTime: 0,
    retry: false,
  });
