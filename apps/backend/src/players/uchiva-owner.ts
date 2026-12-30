import { apiError } from "../api-errors.ts";
import type { ApplicationSessionsService } from "../sessions/application-sessions.service.ts";

export type ApplicationPrincipal = Awaited<
  ReturnType<ApplicationSessionsService["authorize"]>
>;
export type UchivaOwner = { playerId: string; firebaseUid: string };

export function ownerRequired() {
  return apiError(403, "ADMIN_REQUIRED", "Owner approval is required.", {
    messageKey: "admin.owner_required",
  });
}

export function isUchivaOwner(
  principal: ApplicationPrincipal | undefined,
): principal is ApplicationPrincipal & { firebaseUid: string } {
  const uid = process.env.UCHIVA_OWNER_FIREBASE_UID;
  return Boolean(uid && principal?.firebaseUid === uid);
}

export function requireUchivaOwner(
  principal: ApplicationPrincipal | undefined,
): UchivaOwner {
  if (!principal || !isUchivaOwner(principal)) throw ownerRequired();
  return { playerId: principal.playerId, firebaseUid: principal.firebaseUid };
}
