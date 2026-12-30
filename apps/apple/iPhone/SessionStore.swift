import Foundation
import Observation
import UchivaCore

@MainActor
@Observable
final class SessionStore {
    enum ApprovalStatus: String, Decodable {
        case pending, approved, rejected, suspended

        func localizedMessage(locale: Locale) -> String {
            switch self {
            case .pending: localized("signin.approval.pending", locale: locale)
            case .approved: localized("signin.approval.approved", locale: locale)
            case .rejected: localized("signin.approval.rejected", locale: locale)
            case .suspended: localized("signin.approval.suspended", locale: locale)
            }
        }
    }

    struct Registration: Decodable {
        let email: String
        let registrationToken: String
        let expiresAt: TimeInterval
        let approval: ApprovalStatus?

        private enum Keys: String, CodingKey { case email, player, registrationToken, expiresAt, approvalStatus }
        private struct Profile: Decodable { let email: String }
        init(from decoder: Decoder) throws {
            let values = try decoder.container(keyedBy: Keys.self)
            registrationToken = try values.decode(String.self, forKey: .registrationToken)
            expiresAt = try values.decode(TimeInterval.self, forKey: .expiresAt)
            approval = try values.decodeIfPresent(ApprovalStatus.self, forKey: .approvalStatus)
            if let profile = try values.decodeIfPresent(Profile.self, forKey: .player) { email = profile.email }
            else { email = try values.decode(String.self, forKey: .email) }
        }
    }

    private struct IssuedSession: Decodable {
        let player: Player
        let access: AccessCredential
        let refresh: String
    }

    private struct RenewedSession: Decodable {
        let access: AccessCredential
        let refresh: String
    }

    private enum Bootstrap: Decodable {
        case registration(Registration), session(IssuedSession)

        init(from decoder: Decoder) throws {
            let kind = try decoder.container(keyedBy: Key.self).decode(String.self, forKey: .kind)
            switch kind {
            case "registration", "approval": self = .registration(try Registration(from: decoder))
            case "session": self = .session(try IssuedSession(from: decoder))
            default: throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Unexpected sign-in result"))
            }
        }

        private enum Key: String, CodingKey { case kind }
    }

    let api: APIClient
    private let credentials: any CredentialStore
    private let firebase: any FirebaseProofProvider
    private var stored: StoredSession?
    private var renewal: Task<StoredSession, Error>?
    private var loaded = false
    private(set) var registration: Registration?
    private(set) var busy = false
    private(set) var lastError: Error?

    var message: String? {
        lastError.map { localizedErrorText($0, locale: LocaleStore.shared.effectiveLocale) }
    }

    var player: Player? { stored?.player }
    var scope: UUID? { stored?.scope }
    var hasRestored: Bool { loaded }

    init(api: APIClient, credentials: any CredentialStore, firebase: (any FirebaseProofProvider)? = nil) {
        self.api = api
        self.credentials = credentials
        self.firebase = firebase ?? FirebaseSignIn()
    }

    static func configured() -> SessionStore? {
        guard let value = Bundle.main.object(forInfoDictionaryKey: "UchivaAPIOrigin") as? String,
              let origin = URL(string: value), APIClient.https(origin), origin.path.isEmpty, origin.query == nil
        else { return nil }
        return SessionStore(api: APIClient(origin: origin), credentials: KeychainCredentials(origin: origin))
    }

    func restore() async {
        guard !busy else { return }
        if loaded {
            if let stored, stored.access.expiresAt <= Date().timeIntervalSince1970 {
                do { _ = try await credential() } catch { lastError = error }
            }
            return
        }
        await run {
            let previous = try credentials.load()
            if let previous, previous.signedOut {
                try await revoke(previous.refresh)
                try credentials.clear()
            } else if let previous {
                stored = previous
                struct Account: Decodable { let player: Player? }
                let account: Account = try await authorized { token in try await api.get("/api/me", token: token) }
                guard let player = account.player else {
                    try invalidate()
                    return
                }
                try updatePlayer(player)
            }
            loaded = true
        }
    }

    func signIn(_ provider: SocialProvider) async {
        await run {
            guard stored == nil else { return }
            if let previous = try credentials.load(), previous.signedOut {
                try await revoke(previous.refresh)
                try credentials.clear()
            }
            guard let proof = try await firebase.proof(for: provider) else { return }
            let result: Bootstrap = try await api.post("/api/session/bootstrap", body: [String: String](), token: proof)
            switch result {
            case .registration(let grant): registration = grant
            case .session(let grant): try establish(grant)
            }
            loaded = true
        }
    }

    func register(_ name: String?) async {
        await run {
            guard let registration else { return }
            guard registration.expiresAt > Date().timeIntervalSince1970 else {
                self.registration = nil
                throw signedOut
            }
            do {
                let result: Bootstrap = try await api.post(
                    "/api/session/registration", body: name.map { ["displayName": $0] } ?? [:], token: registration.registrationToken
                )
                switch result {
                case .registration(let grant): self.registration = grant
                case .session(let grant): try establish(grant)
                }
            } catch let error as APIError where error.requiresSignIn {
                self.registration = nil
                throw error
            }
        }
    }

    func signOut() async {
        await run {
            registration = nil
            firebase.clear()
            guard var previous = stored else { return }
            previous.signedOut = true
            try credentials.save(previous)
            stored = nil
            renewal?.cancel()
            renewal = nil
            try await revoke(previous.refresh)
            try credentials.clear()
            loaded = true
        }
    }

    func updatePlayer(_ player: Player) throws {
        guard var current = stored, current.player.id == player.id else { throw signedOut }
        current.player = player
        try credentials.save(current)
        stored = current
    }

    func authorized<Value>(_ execute: (String) async throws -> Value) async throws -> Value {
        let initial = try await credential()
        do {
            let value = try await execute(initial.access.token)
            guard scope == initial.scope else { throw signedOut }
            return value
        } catch let error as APIError where error.requiresSignIn {
            guard scope == initial.scope else { throw signedOut }
            if error.code == "ACCOUNT_DELETION_PENDING" {
                try invalidate()
                throw error
            }
            let refreshed = try await credential(replacing: initial.access.token)
            do {
                let value = try await execute(refreshed.access.token)
                guard scope == refreshed.scope else { throw signedOut }
                return value
            } catch let error as APIError where error.requiresSignIn {
                if scope == refreshed.scope { try invalidate() }
                throw error
            }
        }
    }

    private var signedOut: APIError {
        APIError(status: 401, code: "AUTHENTICATION_REQUIRED", message: "Sign in to continue.")
    }

    private func credential(replacing failedToken: String? = nil) async throws -> StoredSession {
        guard let current = stored else { throw signedOut }
        if let renewal { return try await renewal.value }
        if current.access.expiresAt > Date().timeIntervalSince1970 + 5, current.access.token != failedToken {
            return current
        }
        var pending = current
        let operation = current.operationId ?? UUID()
        pending.operationId = operation
        try credentials.save(pending)
        stored = pending
        let task = Task {
            defer { if scope == pending.scope { renewal = nil } }
            do {
                let reply: RenewedSession = try await api.post(
                    "/api/session/refresh", body: ["operationId": operation.uuidString.lowercased()], token: pending.refresh
                )
                guard var current = stored, current.scope == pending.scope else { throw signedOut }
                current.access = reply.access
                current.refresh = reply.refresh
                current.operationId = nil
                try credentials.save(current)
                stored = current
                return current
            } catch let error as APIError where error.requiresSignIn {
                if scope == pending.scope { try invalidate() }
                throw error
            }
        }
        renewal = task
        return try await task.value
    }

    private func establish(_ response: IssuedSession) throws {
        let credential = StoredSession(scope: UUID(), access: response.access, refresh: response.refresh, player: response.player)
        try credentials.save(credential)
        stored = credential
        registration = nil
    }

    private func invalidate() throws {
        stored = nil
        renewal?.cancel()
        renewal = nil
        registration = nil
        try credentials.clear()
    }

    private func revoke(_ token: String) async throws {
        do {
            _ = try await api.data(api.url("/api/session/logout"), token: token, body: Data("{}".utf8))
        } catch let error as APIError where error.requiresSignIn {
            // A revoked session already has the intended server state.
        }
    }

    private func run(_ action: () async throws -> Void) async {
        guard !busy else { return }
        busy = true
        lastError = nil
        defer { busy = false }
        do { try await action() }
        catch is CancellationError { }
        catch { lastError = error }
    }
}
