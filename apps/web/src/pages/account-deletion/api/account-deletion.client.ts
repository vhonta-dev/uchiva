import { request } from "@/shared/api/request";

type Successor = { id: string; displayName: string };
type Competition = { id: string; name: string; successors: Successor[] };
type Options = {
  player: { id: string; displayName: string; email: string };
  status: "ready" | "queued";
  competitions: Competition[];
};

export type Handoff = { competitionId: string; playerId: string };

export const accountDeletionOptions = (signal: AbortSignal) =>
  request<Options>("me/deletion", { signal });

export const queueAccountDeletion = (playerId: string, handoffs: Handoff[]) =>
  request<{ status: "queued" }>("me/deletion", {
    body: { playerId, confirmed: true, handoffs },
  });
