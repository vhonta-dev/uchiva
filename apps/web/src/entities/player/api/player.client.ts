import { ApiError, request } from "@/shared/api/request";
import type { Player, Profile } from "../model/player";

export type ApprovalStatus = "pending" | "approved" | "rejected" | "suspended";
export type CurrentPlayer =
  | { player: Profile }
  | { player: null; email: string; approval?: ApprovalStatus };
type RegistrationResponse =
  | { kind: "registration"; email: string }
  | { kind: "approval"; player: Profile; approvalStatus: ApprovalStatus }
  | { kind: "session"; player: Profile };

function registrationView(response: RegistrationResponse): CurrentPlayer {
  if (response.kind === "session") return { player: response.player };
  if (response.kind === "approval")
    return {
      player: null,
      email: response.player.email,
      approval: response.approvalStatus,
    };
  return { player: null, email: response.email };
}

export async function fetchCurrentPlayer(signal: AbortSignal) {
  try {
    return await request<CurrentPlayer>("me", { signal });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 401) throw error;
    return registrationView(
      await request<RegistrationResponse>("session/registration", { signal }),
    );
  }
}

export function fetchPlayers(signal: AbortSignal) {
  return request<{ players: Player[] }>("players", { signal });
}

export async function registerPlayer(body: {
  displayName: string;
  email: string;
}) {
  return registrationView(
    await request<RegistrationResponse>("session/registration", {
      body: { displayName: body.displayName },
    }),
  );
}

export function saveAvatar(photo: File | null) {
  return photo
    ? request<{ player: Profile }>("me/avatar", { photo })
    : request<{ player: Profile }>("me/avatar/remove", { body: {} });
}

export async function retryApproval(): Promise<CurrentPlayer> {
  return registrationView(
    await request<RegistrationResponse>("session/registration", { body: {} }),
  );
}
