import Foundation
import SwiftUI
import UchivaCore

func watchLocalized(_ key: String.LocalizationValue, locale: Locale, bundle: Bundle = .main) -> String {
    let resource = LocalizedStringResource(
        key,
        table: nil,
        locale: locale,
        bundle: .atURL(bundle.bundleURL)
    )
    return String(localized: resource)
}

func watchLocalizedKey(_ key: String, locale: Locale, bundle: Bundle = .main) -> String {
    watchLocalized(String.LocalizationValue(key), locale: locale, bundle: bundle)
}

extension ScoringMode {
    func watchTitle(locale: Locale) -> String {
        switch self {
        case .single: watchLocalized("watch.scoring_mode.single", locale: locale)
        case .twoWatch: watchLocalized("watch.scoring_mode.two_watch", locale: locale)
        case .courtside: watchLocalized("watch.scoring_mode.courtside", locale: locale)
        }
    }
}

extension WatchActiveGame {
    func watchDisplayTitle(locale: Locale) -> String {
        if isOperator, let firstPlayerName, let secondPlayerName {
            return watchLocalized("watch.matchup \(firstPlayerName) \(secondPlayerName)", locale: locale)
        }
        return isOperator ? opponentName : watchLocalized("watch.vs_opponent \(opponentName)", locale: locale)
    }
}

extension WatchSnapshot {
    func watchResultText(locale: Locale) -> String? {
        guard result != nil else { return nil }
        if let winnerId, let winner = players.first(where: { $0.id == winnerId }) {
            return watchLocalized("watch.result.wins \(winner.name)", locale: locale)
        }
        if result == "Game abandoned" {
            return watchLocalized("watch.result.abandoned", locale: locale)
        }
        if players.count == 2, ScoringRules.hasWinner(players.map(\.score), target: target) {
            let winner = players[0].score > players[1].score ? players[0].name : players[1].name
            return watchLocalized("watch.result.wins \(winner)", locale: locale)
        }
        return watchLocalized("watch.result.finished", locale: locale)
    }
}

extension WatchSnapshot.Correction {
    func watchLabel(locale: Locale) -> String {
        if isAbandon {
            return watchLocalized("watch.abandon_game", locale: locale)
        }
        if isAwardPoint, let name = resolvedPlayerName {
            return watchLocalized("watch.point_for \(name)", locale: locale)
        }
        return label
    }
}

enum WatchNotice: Equatable, Sendable {
    case key(String)

    func text(locale: Locale) -> String {
        switch self {
        case .key(let key):
            return watchLocalizedKey(key, locale: locale)
        }
    }

    static func fromReply(_ reply: WatchReply, fallback: WatchNotice) -> WatchNotice {
        if let messageKey = reply.messageKey, let mapped = mapMessageKey(messageKey) {
            return .key(mapped)
        }
        if let code = reply.code, let mapped = mapCode(code) {
            return .key(mapped)
        }
        switch reply.status {
        case .incompatible:
            return .key("watch.status.update_both_devices")
        case .signedOut:
            return .key("watch.status.sign_in_on_iphone")
        case .missing:
            return .key("watch.feedback.game_unavailable")
        default:
            return fallback
        }
    }

    private static func mapMessageKey(_ key: String) -> String? {
        switch key {
        case "watch.status.update_both_devices",
             "watch.status.sign_in_on_iphone",
             "watch.status.open_iphone_restore",
             "watch.error.choose_opponent_target",
             "watch.feedback.game_unavailable",
             "watch.error.courtside_only",
             "watch.error.update_watch",
             "watch.error.invalid_action",
             "watch.feedback.invitation_failed",
             "watch.error.not_game_participant",
             "watch.error.iphone_unreachable":
            return key
        case "game.history.stale_correction":
            return "watch.error.stale_game_history"
        case "game.history.stale_rematch":
            return "watch.error.stale_rematch"
        case "game.rematch.unavailable", "game.rematch.organizer_ineligible":
            return "watch.error.rematch_unavailable"
        case "game.access.watch", "game.access.score", "game.access.abandon":
            return "watch.error.not_game_participant"
        case "game.players.operator", "game.players.player":
            return "watch.error.choose_opponent_target"
        default:
            return nil
        }
    }

    private static func mapCode(_ code: String) -> String? {
        switch code {
        case "WATCH_INCOMPATIBLE": return "watch.status.update_both_devices"
        case "WATCH_SIGNED_OUT", "AUTHENTICATION_REQUIRED", "APPLICATION_SESSION_REQUIRED":
            return "watch.status.sign_in_on_iphone"
        case "WATCH_SESSION_UNAVAILABLE": return "watch.status.open_iphone_restore"
        case "COURTSIDE_ONLY": return "watch.error.courtside_only"
        case "WATCH_UPDATE_REQUIRED": return "watch.error.update_watch"
        case "IPHONE_UNREACHABLE": return "watch.error.iphone_unreachable"
        case "COMPETITION_ENDED": return "watch.error.competition_ended"
        case "COMPETITION_GAME_NOT_FOUND", "COMPETITION_NOT_FOUND": return "watch.feedback.game_unavailable"
        case "GAME_INVITATION_NOT_FOUND": return "watch.feedback.invitation_failed"
        case "GAME_NOT_IN_PROGRESS": return "watch.error.game_not_in_progress"
        case "GAME_NOT_FINISHED": return "watch.error.game_not_finished"
        case "GAME_HISTORY_LOCKED": return "watch.error.game_history_locked"
        case "STALE_GAME_HISTORY": return "watch.error.stale_game_history"
        case "PLAYER_ALREADY_IN_GAME": return "watch.error.player_already_in_game"
        case "RALLY_ALREADY_RECORDED": return "watch.error.rally_already_recorded"
        case "WATCH_OWN_POINT_ONLY": return "watch.error.watch_own_point_only"
        case "NOT_GAME_ORGANIZER": return "watch.error.not_game_organizer"
        case "NOT_GAME_PARTICIPANT": return "watch.error.not_game_participant"
        case "SCORING_MODE_CHANGED": return "watch.feedback.point_not_saved_mode_changed"
        case "SCORING_MODE_UNAVAILABLE": return "watch.error.scoring_mode_unavailable"
        case "GAME_NOT_ELIGIBLE_FOR_REMATCH": return "watch.error.rematch_unavailable"
        case "FINISH_UNAVAILABLE": return "watch.error.finish_unavailable"
        case "INVALID_GAME_PLAYERS": return "watch.error.choose_opponent_target"
        case "INVALID_INPUT": return "watch.error.invalid_action"
        default: return nil
        }
    }
}

struct WatchLanguageSelectionList: View {
    let localeStore: LocaleStore
    let backTitle: String?
    let onClose: (() -> Void)?
    @Environment(\.locale) private var locale

    private let rose = Color(uchiva: UchivaTokens.rose)

    var body: some View {
        List {
            Section(watchLocalized("language.title", locale: locale)) {
                Button {
                    localeStore.select(nil)
                } label: {
                    HStack {
                        Text("\(AppLanguage.resolve().flag) \(watchLocalized("language.system", locale: locale))")
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                        Spacer()
                        if localeStore.selectedLanguage == nil {
                            Image(systemName: "checkmark")
                                .font(.body.weight(.semibold))
                                .foregroundStyle(rose)
                        }
                    }
                }
                .accessibilityAddTraits(localeStore.selectedLanguage == nil ? .isSelected : [])

                ForEach(AppLanguage.allCases) { language in
                    Button {
                        localeStore.select(language)
                    } label: {
                        HStack {
                            Text("\(language.flag) \(language.nativeName)")
                                .lineLimit(1)
                                .minimumScaleFactor(0.85)
                            Spacer()
                            if localeStore.selectedLanguage == language {
                                Image(systemName: "checkmark")
                                    .font(.body.weight(.semibold))
                                    .foregroundStyle(rose)
                            }
                        }
                    }
                    .accessibilityAddTraits(localeStore.selectedLanguage == language ? .isSelected : [])
                }

                if let backTitle, let onClose {
                    Button(backTitle, action: onClose)
                }
            }
        }
        .containerBackground(Color(uchiva: UchivaTokens.Dark.panel).gradient, for: .tabView)
    }
}
