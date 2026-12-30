import Foundation
import Security
import UchivaCore

struct AccessCredential: Codable, Equatable {
    let token: String
    let expiresAt: TimeInterval
}

struct StoredSession: Codable, Equatable {
    let scope: UUID
    var access: AccessCredential
    var refresh: String
    var player: Player
    var operationId: UUID?
    var signedOut = false
}

protocol CredentialStore {
    func load() throws -> StoredSession?
    func save(_ credential: StoredSession) throws
    func clear() throws
}

struct KeychainCredentials: CredentialStore {
    let origin: URL

    private var item: [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "dev.vhonta.uchiva.firebase-application-session",
            kSecAttrAccount as String: origin.absoluteString,
        ]
    }

    func load() throws -> StoredSession? {
        var query = item
        query[kSecReturnData as String] = true
        query[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        try check(status)
        guard let data = result as? Data else { throw CocoaError(.coderReadCorrupt) }
        return try JSONDecoder().decode(StoredSession.self, from: data)
    }

    func save(_ credential: StoredSession) throws {
        let data = try JSONEncoder().encode(credential)
        let attributes: [String: Any] = [
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]
        let status = SecItemUpdate(item as CFDictionary, attributes as CFDictionary)
        if status == errSecItemNotFound {
            try check(SecItemAdd(item.merging(attributes) { _, value in value } as CFDictionary, nil))
        } else {
            try check(status)
        }
    }

    func clear() throws {
        let status = SecItemDelete(item as CFDictionary)
        if status != errSecItemNotFound { try check(status) }
    }

    private func check(_ status: OSStatus) throws {
        if status != errSecSuccess {
            throw APIError(
                status: 0,
                code: nil,
                message: "Uchiva could not access its Keychain. Unlock the iPhone and try again.",
                messageKey: "client.keychain_unavailable"
            )
        }
    }
}
