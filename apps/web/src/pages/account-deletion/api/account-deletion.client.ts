import { request } from "@/shared/api/request";

type Successor = { id: string; displayName: string };
type Competition = { id: string; name: string; successors: Successor[] };
type Options = {
  player: { id: string; displayName: string; email: string } | null;
  email: string;
  status: "ready" | "queued";
  competitions: Competition[];
};

export type Handoff = { competitionId: string; playerId: string };

export const accountDeletionOptions = (
  signal: AbortSignal,
  firebaseProof: string,
) => request<Options>("me/deletion", { signal, firebaseProof });

export const queueAccountDeletion = (
  playerId: string | null,
  handoffs: Handoff[],
  firebaseProof: string,
) =>
  request<{ status: "queued" }>("me/deletion", {
    body: { playerId, confirmed: true, handoffs },
    firebaseProof,
  });
