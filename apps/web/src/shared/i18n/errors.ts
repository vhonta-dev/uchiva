import type { IntlShape } from "react-intl";
import { ApiError } from "@/shared/api/request";

const clientCodeToMessageId: Record<string, string> = {
  NETWORK_ERROR: "error.network",
  UNEXPECTED_RESPONSE: "error.unexpectedResponse",
  SESSION_RENEWAL_FAILED: "error.sessionRenewal",
  APPLICATION_SESSION_REQUIRED: "error.signInRequired",
  AUTHENTICATION_REQUIRED: "error.signInRequired",
  SIGN_IN_AGAIN_REQUIRED: "error.signInAgain",
  SIGN_OUT_INCOMPLETE: "error.signOutIncomplete",
  FIREBASE_SESSION_CONFIG_UNAVAILABLE: "error.firebaseConfigUnavailable",
  FIREBASE_DIFFERENT_CREDENTIAL: "error.firebaseDifferentCredential",
  FIREBASE_POPUP_BLOCKED: "error.firebasePopupBlocked",
  FIREBASE_SIGN_IN_FAILED: "error.firebaseSignInFailed",
  PUSH_SETUP_FAILED: "error.pushSetupFailed",
  PUSH_BLOCKED: "error.pushBlocked",
  INVITATION_OPEN_FAILED: "error.invitationOpenFailed",
};

const apiCodeFallbackMessageKey: Record<string, string> = {
  INVALID_INPUT: "input.invalid_body",
  INVALID_AVATAR: "avatar.unsupported",
  INVALID_GAME_PLAYERS: "game.players.player",
  INVALID_ROSTER: "roster.min_competitors",
  NOT_GAME_PARTICIPANT: "game.access.score",
  ORIGIN_MISMATCH: "origin.request",
  ADMIN_REQUIRED: "admin.owner_required",
  REGISTRATION_REQUIRED: "registration.profile_required",
  IDENTITY_LINK_REQUIRED: "identity.conflict",
  STALE_GAME_HISTORY: "game.history.stale_correction",
  GAME_NOT_ELIGIBLE_FOR_REMATCH: "game.rematch.unavailable",
  DATABASE_UNAVAILABLE: "database.unavailable",
};

const defaultParamsForKey: Record<string, Record<string, string | number>> = {
  "avatar.unsupported": { maxMegapixels: 24 },
  "roster.min_competitors": { min: 2 },
  "input.display_name_max_length": { maxLength: 160 },
  "input.player_search_max_length": { maxLength: 160 },
  "input.guest_name_max_length": { maxLength: 160 },
};

function hasMessage(intl: IntlShape, id: string) {
  return Object.hasOwn(intl.messages, id);
}

export function formatLocalizedError(intl: IntlShape, error: Error): string {
  if (error instanceof ApiError) {
    if (error.messageKey) {
      const id = `error.api.${error.messageKey}`;
      if (hasMessage(intl, id)) {
        return intl.formatMessage(
          { id },
          { ...defaultParamsForKey[error.messageKey], ...error.params },
        );
      }
    }
    if (error.code) {
      const mappedClient = clientCodeToMessageId[error.code];
      if (mappedClient && hasMessage(intl, mappedClient)) {
        return intl.formatMessage({ id: mappedClient }, error.params);
      }
      const codeId = `error.code.${error.code}`;
      if (hasMessage(intl, codeId)) {
        return intl.formatMessage({ id: codeId }, error.params);
      }
      const fallbackKey = apiCodeFallbackMessageKey[error.code];
      if (fallbackKey) {
        const keyId = `error.api.${fallbackKey}`;
        if (hasMessage(intl, keyId)) {
          return intl.formatMessage(
            { id: keyId },
            { ...defaultParamsForKey[fallbackKey], ...error.params },
          );
        }
      }
    }
    if (error.status === 401) {
      return intl.formatMessage({ id: "error.signInAgain" });
    }
    if (error.status === 0) {
      return intl.formatMessage({ id: "error.network" });
    }
  }
  return intl.formatMessage({ id: "error.generic" });
}
