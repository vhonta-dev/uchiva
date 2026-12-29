import { requestBlob } from "@/shared/api/request";

export const fetchAvatar = (playerId: string, signal: AbortSignal) =>
  requestBlob(`players/${encodeURIComponent(playerId)}/avatar`, signal);
