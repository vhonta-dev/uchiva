import Foundation
import UchivaCore

struct APIError: LocalizedError, Sendable {
    let status: Int
    let code: String?
    let messageKey: String?
    let params: [String: ErrorParamValue]?
    let message: String

    init(
        status: Int,
        code: String?,
        message: String,
        messageKey: String? = nil,
        params: [String: ErrorParamValue]? = nil
    ) {
        self.status = status
        self.code = code
        self.messageKey = messageKey
        self.params = params
        self.message = message
    }

    var errorDescription: String? {
        localizedMessage(locale: currentAppLocale())
    }

    var requiresSignIn: Bool {
        status == 401 || (300..<400).contains(status) || code == "ACCOUNT_DELETION_PENDING"
    }

    func localizedMessage(locale: Locale) -> String {
        if let messageKey {
            if let mapped = Self.localizeMessageKey(messageKey, params: params, locale: locale) {
                return mapped
            }
        }
        if let code {
            if let mapped = Self.localizeCode(code, locale: locale) {
                return mapped
            }
        }
        return localized("error.generic", locale: locale)
    }

    private static func localizeMessageKey(
        _ key: String,
        params: [String: ErrorParamValue]?,
        locale: Locale
    ) -> String? {
        switch key {
        case "client.sign_in_failed":
            return localized("error.sign_in_failed", locale: locale)
        case "client.sign_in_unavailable":
            return localized("error.sign_in_unavailable", locale: locale)
        case "client.keychain_unavailable":
            return localized("error.keychain_unavailable", locale: locale)
        case "client.live_updates_unavailable":
            return localized("error.live_updates_unavailable", locale: locale)
        case "client.competition_unavailable":
            return localized("error.competition_unavailable", locale: locale)
        case "client.game_unavailable":
            return localized("error.game_unavailable", locale: locale)
        case "avatar.unsupported":
            let maxMP = params?["maxMegapixels"]?.intValue ?? 24
            return localized("error.api.avatar.unsupported \(maxMP)", locale: locale)
        case "input.display_name_max_length":
            let maxLen = params?["maxLength"]?.intValue ?? 160
            return localized("error.api.input.display_name_max_length \(maxLen)", locale: locale)
        case "input.guest_name_max_length":
            let maxLen = params?["maxLength"]?.intValue ?? 160
            return localized("error.api.input.guest_name_max_length \(maxLen)", locale: locale)
        case "input.player_search_max_length":
            let maxLen = params?["maxLength"]?.intValue ?? 160
            return localized("error.api.input.player_search_max_length \(maxLen)", locale: locale)
        case "roster.min_competitors":
            let minCount = params?["min"]?.intValue ?? 2
            return localized("error.api.roster.min_competitors \(minCount)", locale: locale)
        case "admin.deletion_verification_required",
             "admin.owner_required",
             "avatar.empty",
             "database.unavailable",
             "game.access.abandon",
             "game.access.score",
             "game.access.watch",
             "game.history.stale_correction",
             "game.history.stale_rematch",
             "game.players.operator",
             "game.players.player",
             "game.rematch.organizer_ineligible",
             "game.rematch.unavailable",
             "identity.conflict",
             "identity.unverifiable",
             "input.approval_decision_required",
             "input.competition_name_required",
             "input.display_name_required",
             "input.entitlement_key_invalid",
             "input.expiry_invalid",
             "input.guest_name_required",
             "input.invalid_body",
             "input.profile_to_delete_required",
             "input.push_provider_unsupported",
             "input.renewal_id_invalid",
             "input.verify_ownership_required",
             "origin.live_updates",
             "origin.request",
             "profile.save_failed",
             "registration.operator_required",
             "registration.profile_required",
             "roster.distinct_players",
             "roster.include_self",
             "roster.invalid_guests",
             "roster.registered_players":
            return localizedKey("error.api.\(key)", locale: locale)
        default:
            return nil
        }
    }

    private static func localizeCode(_ code: String, locale: Locale) -> String? {
        switch code {
        case "APPLICATION_SESSION_REQUIRED", "AUTHENTICATION_REQUIRED":
            return localized("error.api.code.AUTHENTICATION_REQUIRED", locale: locale)
        case "SESSION_SIGNING_UNAVAILABLE", "IDENTITY_UNAVAILABLE":
            return localized("error.api.code.IDENTITY_UNAVAILABLE", locale: locale)
        case "ADMIN_REQUIRED":
            return localized("error.api.admin.owner_required", locale: locale)
        case "DATABASE_UNAVAILABLE":
            return localized("error.api.database.unavailable", locale: locale)
        case "INVALID_AVATAR":
            return localized("error.api.avatar.unsupported \(24)", locale: locale)
        case "INVALID_GAME_PLAYERS":
            return localized("error.api.game.players.player", locale: locale)
        case "INVALID_INPUT":
            return localized("error.api.input.invalid_body", locale: locale)
        case "INVALID_ROSTER":
            return localized("error.api.roster.min_competitors \(2)", locale: locale)
        case "NOT_GAME_PARTICIPANT":
            return localized("error.api.game.access.score", locale: locale)
        case "ORIGIN_MISMATCH":
            return localized("error.api.origin.request", locale: locale)
        case "REGISTRATION_REQUIRED":
            return localized("error.api.registration.profile_required", locale: locale)
        case "STALE_GAME_HISTORY":
            return localized("error.api.game.history.stale_correction", locale: locale)
        case "GAME_NOT_ELIGIBLE_FOR_REMATCH":
            return localized("error.api.game.rematch.unavailable", locale: locale)
        case "IDENTITY_LINK_REQUIRED":
            return localized("error.api.identity.conflict", locale: locale)
        case "ACCOUNT_CHANGED",
             "ACCOUNT_DELETION_PENDING",
             "ACCOUNT_NOT_FOUND",
             "ACTION_ID_CONFLICT",
             "ALREADY_ON_ROSTER",
             "APPROVAL_CHANGED",
             "APPROVAL_REQUIRED",
             "AVATAR_CHANGED",
             "AVATAR_NOT_FOUND",
             "AVATAR_ROUTE_RETIRED",
             "AVATAR_STORAGE_UNAVAILABLE",
             "CAPABILITY_REQUIRED",
             "COMPETITION_ENDED",
             "COMPETITION_GAME_NOT_FOUND",
             "COMPETITION_NOT_FOUND",
             "CORRECTION_ACTION_CONFLICT",
             "DUPLICATE_GUEST_NAME",
             "ENTITLEMENT_NOT_FOUND",
             "FINISH_UNAVAILABLE",
             "FREE_CAPABILITY_REQUIRED",
             "FREE_TIER_IMPLICIT",
             "FRIEND_REQUEST_NOT_FOUND",
             "GAME_CREATION_ACTION_CONFLICT",
             "GAME_HISTORY_LOCKED",
             "GAME_INVITATION_NOT_FOUND",
             "GAME_NOT_FINISHED",
             "GAME_NOT_IN_PROGRESS",
             "HANDOFF_CHANGED",
             "INVALID_FRIEND_TARGET",
             "INVALID_SCORING_PLAYER",
             "LIVE_UPDATES_UNAVAILABLE",
             "NOT_COMPETITION_OPERATOR",
             "NOT_COMPETITION_ORGANIZER",
             "NOT_FRIEND_REQUEST_RECIPIENT",
             "NOT_GAME_ORGANIZER",
             "OPERATOR_ACTIVE_GAME",
             "PLAYER_ALREADY_IN_GAME",
             "PLAYER_NOT_FOUND",
             "PLAYER_SEARCH_THROTTLED",
             "POINT_ACTION_CONFLICT",
             "PUSH_UNAVAILABLE",
             "RALLY_ALREADY_RECORDED",
             "RECENT_SIGN_IN_REQUIRED",
             "REGISTRATION_GRANT_REQUIRED",
             "SCORING_MODE_ACTION_CONFLICT",
             "SCORING_MODE_CHANGED",
             "SCORING_MODE_UNAVAILABLE",
             "SESSION_RENEWAL_UNAVAILABLE",
             "WATCH_OWN_POINT_ONLY":
            return localizedKey("error.api.code.\(code)", locale: locale)
        default:
            return nil
        }
    }
}

func localizedErrorText(_ error: Error, locale: Locale) -> String {
    if let apiError = error as? APIError {
        return apiError.localizedMessage(locale: locale)
    }
    return localized("error.generic", locale: locale)
}

enum CompetitionEvent: Sendable, Equatable {
    case ready(Int?)
    case heartbeat
    case changed(Int)
}

final class APIClient: Sendable {
    let origin: URL
    private let session: URLSession

    init(origin: URL, transport: URLSession? = nil) {
        self.origin = origin
        let config = URLSessionConfiguration.default
        config.httpShouldSetCookies = false
        config.httpCookieAcceptPolicy = .never
        config.httpCookieStorage = nil
        _ = Self.evictLegacyAvatarCache
        config.urlCache = nil
        config.timeoutIntervalForRequest = 15
        session = transport ?? URLSession(configuration: config, delegate: NoRedirect(), delegateQueue: nil)
    }

    private static let evictLegacyAvatarCache: Void = {
        let directory = URL.cachesDirectory.appendingPathComponent("uchiva-http-cache", isDirectory: true)
        try? FileManager.default.removeItem(at: directory)
    }()

    static func https(_ url: URL) -> Bool {
        url.scheme == "https" && url.host != nil && url.user == nil && url.password == nil && url.fragment == nil
    }

    func url(_ path: String, query: [URLQueryItem] = []) throws -> URL {
        guard path.hasPrefix("/"), var parts = URLComponents(url: origin, resolvingAgainstBaseURL: false) else {
            throw URLError(.badURL)
        }
        parts.path = path
        parts.queryItems = query.isEmpty ? nil : query
        guard let url = parts.url, Self.https(url) else { throw URLError(.badURL) }
        return url
    }

    func get<Value: Decodable>(
        _ path: String, token: String? = nil, query: [URLQueryItem] = []
    ) async throws -> Value {
        try await decode(url(path, query: query), token: token)
    }

    func post<Value: Decodable>(
        _ path: String, body: some Encodable, token: String? = nil, query: [URLQueryItem] = []
    ) async throws -> Value {
        try await decode(url(path, query: query), token: token, body: JSONEncoder().encode(body))
    }

    func delete<Value: Decodable>(
        _ path: String, token: String? = nil, query: [URLQueryItem] = []
    ) async throws -> Value {
        try await decode(url(path, query: query), token: token, method: "DELETE")
    }

    func decode<Value: Decodable>(
        _ url: URL, token: String? = nil, body: Data? = nil, contentType: String = "application/json",
        method: String? = nil
    ) async throws -> Value {
        let response = try await data(url, token: token, body: body, contentType: contentType, method: method)
        return try JSONDecoder().decode(Value.self, from: response)
    }

    func data(
        _ url: URL, token: String? = nil, body: Data? = nil, contentType: String = "application/json",
        accept: String = "application/json", method: String? = nil
    ) async throws -> Data {
        guard Self.https(url) else { throw URLError(.badURL) }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        request.setValue("no-store", forHTTPHeaderField: "Cache-Control")
        request.setValue(accept, forHTTPHeaderField: "Accept")
        if let token {
            request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        }
        if let method {
            request.httpMethod = method
        }
        if let body {
            if method == nil { request.httpMethod = "POST" }
            request.httpBody = body
            request.setValue(contentType, forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        guard (200..<300).contains(http.statusCode) else {
            struct Problem: Decodable {
                let code: String?
                let message: String?
                let messageKey: String?
                let params: [String: ErrorParamValue]?
            }
            let problem = try? JSONDecoder().decode(Problem.self, from: data)
            throw APIError(
                status: http.statusCode,
                code: problem?.code,
                message: problem?.message ?? "The server could not complete the request. Try again.",
                messageKey: problem?.messageKey,
                params: problem?.params
            )
        }
        return data
    }

    func events(
        _ path: String, token: String, onEvent: @escaping @Sendable (CompetitionEvent) async -> Void
    ) async throws {
        var request = URLRequest(url: try url(path), timeoutInterval: 45)
        request.setValue("text/event-stream", forHTTPHeaderField: "Accept")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        let (bytes, response) = try await session.bytes(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        guard http.statusCode == 200, http.mimeType == "text/event-stream" else {
            throw APIError(
                status: http.statusCode,
                code: "LIVE_UPDATES_UNAVAILABLE",
                message: "Live updates are unavailable.",
                messageKey: "client.live_updates_unavailable"
            )
        }
        var event = ""
        struct RevisionPayload: Decodable { let revision: Int? }
        let decoder = JSONDecoder()
        for try await line in bytes.lines {
            try Task.checkCancellation()
            if line.hasPrefix("event:") {
                event = line.dropFirst(6).trimmingCharacters(in: .whitespaces)
            } else if line.hasPrefix("data:") {
                let payload = Data(line.dropFirst(5).utf8)
                switch event {
                case "ready":
                    let parsed = try? decoder.decode(RevisionPayload.self, from: payload)
                    let revision = parsed?.revision.flatMap { $0 >= 0 ? $0 : nil }
                    await onEvent(.ready(revision))
                case "heartbeat":
                    await onEvent(.heartbeat)
                case "competition-changed":
                    if let parsed = try? decoder.decode(RevisionPayload.self, from: payload),
                       let revision = parsed.revision, revision >= 0 {
                        await onEvent(.changed(revision))
                    }
                default: break
                }
                event = ""
            }
        }
    }
}

private final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
