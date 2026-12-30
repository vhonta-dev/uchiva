package dev.vhonta.uchiva.mobile.ui.i18n

import dev.vhonta.uchiva.mobile.R
import dev.vhonta.uchiva.mobile.data.network.ApiFailure

internal object ApiErrorMapper {
    fun map(
        error: ApiFailure,
        fallback: UiText = UiText.Resource(R.string.error_generic),
    ): UiText = map(error.messageKey, error.code, error.params, fallback)

    fun map(
        messageKey: String?,
        code: String?,
        params: Map<String, String> = emptyMap(),
        fallback: UiText = UiText.Resource(R.string.error_generic),
    ): UiText {
        fromMessageKey(messageKey, params)?.let { return it }
        fromCode(code, params)?.let { return it }
        return fallback
    }

    private fun fromMessageKey(messageKey: String?, params: Map<String, String>): UiText? = when (messageKey) {
        "admin.owner_required" -> UiText.Resource(R.string.api_error_admin_owner_required)
        "admin.deletion_verification_required" -> UiText.Resource(R.string.api_error_admin_deletion_verification)
        "avatar.empty" -> UiText.Resource(R.string.api_error_avatar_empty)
        "avatar.unsupported" -> UiText.Resource(
            R.string.api_error_avatar_unsupported,
            params["maxMegapixels"]?.toIntOrNull() ?: 24,
        )
        "database.unavailable" -> UiText.Resource(R.string.api_error_database_unavailable)
        "game.access.abandon" -> UiText.Resource(R.string.api_error_game_access_abandon)
        "game.access.score" -> UiText.Resource(R.string.api_error_game_access_score)
        "game.access.watch" -> UiText.Resource(R.string.api_error_game_access_watch)
        "game.history.stale_correction" -> UiText.Resource(R.string.api_error_stale_correction)
        "game.history.stale_rematch" -> UiText.Resource(R.string.api_error_stale_rematch)
        "game.players.operator" -> UiText.Resource(R.string.api_error_game_players_operator)
        "game.players.player" -> UiText.Resource(R.string.api_error_game_players_player)
        "game.rematch.organizer_ineligible" -> UiText.Resource(R.string.api_error_game_rematch_organizer_ineligible)
        "game.rematch.unavailable" -> UiText.Resource(R.string.api_error_game_rematch_unavailable)
        "identity.conflict" -> UiText.Resource(R.string.api_error_identity_conflict)
        "identity.unverifiable" -> UiText.Resource(R.string.api_error_identity_unverifiable)
        "input.competition_name_required" -> UiText.Resource(R.string.api_error_input_competition_name_required)
        "input.display_name_required" -> UiText.Resource(R.string.api_error_input_display_name_required)
        "input.display_name_max_length" -> UiText.Resource(
            R.string.api_error_input_display_name_max_length,
            params["maxLength"]?.toIntOrNull() ?: 160,
        )
        "input.guest_name_required" -> UiText.Resource(R.string.competition_guest_name_required)
        "input.guest_name_max_length" -> UiText.Resource(
            R.string.api_error_input_guest_name_max_length,
            params["maxLength"]?.toIntOrNull() ?: 160,
        )
        "input.player_search_max_length" -> UiText.Resource(
            R.string.api_error_input_player_search_max_length,
            params["maxLength"]?.toIntOrNull() ?: 160,
        )
        "input.invalid_body",
        "input.approval_decision_required",
        "input.verify_ownership_required",
        "input.profile_to_delete_required",
        "input.push_provider_unsupported",
        "input.entitlement_key_invalid",
        "input.expiry_invalid",
        "input.renewal_id_invalid",
        -> UiText.Resource(R.string.api_error_input_invalid)
        "origin.live_updates" -> UiText.Resource(R.string.api_error_origin_live_updates)
        "origin.request" -> UiText.Resource(R.string.api_error_origin_request)
        "profile.save_failed" -> UiText.Resource(R.string.api_error_profile_save_failed)
        "registration.operator_required" -> UiText.Resource(R.string.api_error_registration_operator_required)
        "registration.profile_required" -> UiText.Resource(R.string.api_error_registration_profile_required)
        "roster.distinct_players" -> UiText.Resource(R.string.api_error_roster_distinct_players)
        "roster.include_self" -> UiText.Resource(R.string.api_error_roster_include_self)
        "roster.invalid_guests" -> UiText.Resource(R.string.api_error_roster_invalid_guests)
        "roster.min_competitors" -> UiText.Resource(
            R.string.api_error_roster_min_competitors,
            params["min"]?.toIntOrNull() ?: 2,
        )
        "roster.registered_players" -> UiText.Resource(R.string.api_error_roster_registered_players)
        else -> null
    }

    private fun fromCode(code: String?, params: Map<String, String>): UiText? = when (code) {
        "AUTHENTICATION_REQUIRED", "APPLICATION_SESSION_REQUIRED" -> UiText.Resource(R.string.api_error_auth_required)
        "RECENT_SIGN_IN_REQUIRED" -> UiText.Resource(R.string.api_error_recent_sign_in_required)
        "REGISTRATION_GRANT_REQUIRED" -> UiText.Resource(R.string.api_error_registration_grant_required)
        "ACCOUNT_DELETION_PENDING" -> UiText.Resource(R.string.api_error_account_deletion_pending)
        "APPROVAL_REQUIRED" -> UiText.Resource(R.string.api_error_approval_required)
        "ADMIN_REQUIRED" -> UiText.Resource(R.string.api_error_admin_owner_required)
        "CAPABILITY_REQUIRED" -> UiText.Resource(R.string.api_error_capability_required)
        "NOT_COMPETITION_ORGANIZER" -> UiText.Resource(R.string.api_error_not_competition_organizer)
        "NOT_FRIEND_REQUEST_RECIPIENT" -> UiText.Resource(R.string.api_error_not_friend_recipient)
        "NOT_GAME_ORGANIZER" -> UiText.Resource(R.string.api_error_not_game_organizer)
        "NOT_GAME_PARTICIPANT" -> UiText.Resource(R.string.api_error_game_access_score)
        "ORIGIN_MISMATCH" -> UiText.Resource(R.string.api_error_origin_request)
        "REGISTRATION_REQUIRED" -> UiText.Resource(R.string.api_error_registration_profile_required)
        "WATCH_OWN_POINT_ONLY" -> UiText.Resource(R.string.api_error_watch_own_point_only)
        "ACCOUNT_NOT_FOUND" -> UiText.Resource(R.string.api_error_account_not_found)
        "AVATAR_NOT_FOUND", "AVATAR_ROUTE_RETIRED" -> UiText.Resource(R.string.api_error_avatar_not_found)
        "COMPETITION_GAME_NOT_FOUND" -> UiText.Resource(R.string.api_error_competition_game_not_found)
        "COMPETITION_NOT_FOUND" -> UiText.Resource(R.string.api_error_competition_not_found)
        "ENTITLEMENT_NOT_FOUND" -> UiText.Resource(R.string.api_error_entitlement_not_found)
        "FRIEND_REQUEST_NOT_FOUND" -> UiText.Resource(R.string.api_error_friend_request_not_found)
        "GAME_INVITATION_NOT_FOUND" -> UiText.Resource(R.string.api_error_game_invitation_not_found)
        "NOT_COMPETITION_OPERATOR" -> UiText.Resource(R.string.api_error_not_competition_operator)
        "PLAYER_NOT_FOUND" -> UiText.Resource(R.string.api_error_player_not_found)
        "ACCOUNT_CHANGED" -> UiText.Resource(R.string.api_error_account_changed)
        "ACTION_ID_CONFLICT",
        "CORRECTION_ACTION_CONFLICT",
        "GAME_CREATION_ACTION_CONFLICT",
        "SCORING_MODE_ACTION_CONFLICT",
        -> UiText.Resource(R.string.api_error_action_conflict)
        "ALREADY_ON_ROSTER" -> UiText.Resource(R.string.api_error_already_on_roster)
        "APPROVAL_CHANGED" -> UiText.Resource(R.string.api_error_approval_changed)
        "AVATAR_CHANGED" -> UiText.Resource(R.string.api_error_avatar_changed)
        "COMPETITION_ENDED" -> UiText.Resource(R.string.api_error_competition_ended)
        "DUPLICATE_GUEST_NAME" -> UiText.Resource(R.string.api_error_duplicate_guest_name)
        "FINISH_UNAVAILABLE" -> UiText.Resource(R.string.api_error_finish_unavailable)
        "GAME_HISTORY_LOCKED" -> UiText.Resource(R.string.api_error_game_history_locked)
        "GAME_NOT_ELIGIBLE_FOR_REMATCH" -> UiText.Resource(R.string.api_error_game_rematch_unavailable)
        "GAME_NOT_FINISHED" -> UiText.Resource(R.string.api_error_game_not_finished)
        "GAME_NOT_IN_PROGRESS" -> UiText.Resource(R.string.api_error_game_not_in_progress)
        "HANDOFF_CHANGED" -> UiText.Resource(R.string.api_error_handoff_changed)
        "IDENTITY_LINK_REQUIRED" -> UiText.Resource(R.string.api_error_identity_conflict)
        "INVALID_AVATAR" -> UiText.Resource(
            R.string.api_error_avatar_unsupported,
            params["maxMegapixels"]?.toIntOrNull() ?: 24,
        )
        "INVALID_FRIEND_TARGET" -> UiText.Resource(R.string.api_error_invalid_friend_target)
        "INVALID_GAME_PLAYERS" -> UiText.Resource(R.string.api_error_game_players_player)
        "INVALID_INPUT" -> UiText.Resource(R.string.api_error_input_invalid)
        "INVALID_ROSTER" -> UiText.Resource(
            R.string.api_error_roster_min_competitors,
            params["min"]?.toIntOrNull() ?: 2,
        )
        "INVALID_SCORING_PLAYER" -> UiText.Resource(R.string.api_error_invalid_scoring_player)
        "OPERATOR_ACTIVE_GAME" -> UiText.Resource(R.string.api_error_operator_active_game)
        "PLAYER_ALREADY_IN_GAME" -> UiText.Resource(R.string.api_error_player_already_in_game)
        "POINT_ACTION_CONFLICT" -> UiText.Resource(R.string.api_error_point_action_conflict)
        "RALLY_ALREADY_RECORDED" -> UiText.Resource(R.string.api_error_rally_already_recorded)
        "SCORING_MODE_CHANGED" -> UiText.Resource(R.string.api_error_scoring_mode_changed)
        "SCORING_MODE_UNAVAILABLE" -> UiText.Resource(R.string.api_error_scoring_mode_unavailable)
        "STALE_GAME_HISTORY" -> UiText.Resource(R.string.api_error_stale_correction)
        "PLAYER_SEARCH_THROTTLED" -> UiText.Resource(R.string.api_error_player_search_throttled)
        "AVATAR_STORAGE_UNAVAILABLE" -> UiText.Resource(R.string.api_error_avatar_storage_unavailable)
        "DATABASE_UNAVAILABLE" -> UiText.Resource(R.string.api_error_database_unavailable)
        "IDENTITY_UNAVAILABLE", "SESSION_SIGNING_UNAVAILABLE" -> UiText.Resource(R.string.api_error_identity_unavailable)
        "LIVE_UPDATES_UNAVAILABLE" -> UiText.Resource(R.string.error_live_updates)
        "PUSH_UNAVAILABLE" -> UiText.Resource(R.string.api_error_push_unavailable)
        "SESSION_RENEWAL_UNAVAILABLE" -> UiText.Resource(R.string.api_error_session_renewal_unavailable)
        "PHOTO_TOO_LARGE" -> UiText.Resource(R.string.error_photo_too_large)
        else -> null
    }
}
