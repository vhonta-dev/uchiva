import { apiError } from "../api-errors.ts";
import type { ApplicationSessionsService } from "../sessions/application-sessions.service.ts";

export type ApplicationPrincipal = Awaited<
  ReturnType<ApplicationSessionsService["authorize"]>
>;
export type UchivaOwner = { playerId: string; firebaseUid: string };

export function ownerRequired() {
  return apiError(403, "ADMIN_REQUIRED", "Owner approval is required.");
}

export function requireUchivaOwner(
  principal: ApplicationPrincipal | undefined,
): UchivaOwner {
  const uid = process.env.UCHIVA_OWNER_FIREBASE_UID;
  if (!uid || principal?.firebaseUid !== uid) throw ownerRequired();
  return { playerId: principal.playerId, firebaseUid: uid };
}
