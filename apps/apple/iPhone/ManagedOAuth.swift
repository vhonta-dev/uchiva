import AuthenticationServices
import CryptoKit
import UIKit

@MainActor
final class ManagedOAuth: NSObject, ASWebAuthenticationPresentationContextProviding {
    private struct Resource: Decodable {
        let resource: String
        let authorization_servers: [URL]
        let protected: Bool
    }

    private struct Metadata: Decodable {
        let issuer: URL
        let registration_endpoint: URL
        let authorization_endpoint: URL
        let token_endpoint: URL
    }

    enum Failure: LocalizedError {
        case configuration, callback, canceled

        var errorDescription: String? {
            switch self {
            case .configuration: "Uchiva sign-in is unavailable at this server."
            case .callback: "Sign-in could not be verified. Try again."
            case .canceled: nil
            }
        }
    }

    private let api: APIClient
    private let redirect: URL
    private var browser: ASWebAuthenticationSession?
    private var anchor: ASPresentationAnchor?

    init(api: APIClient, bundleIdentifier: String) {
        self.api = api
        redirect = URL(string: "\(bundleIdentifier):/oauth/callback")!
    }

    func accessToken() async throws -> String {
        let path = "/api/session/access"
        let resourceURL = try api.url(path)
        let resource: Resource = try await api.get("/.well-known/cloudflare-access-protected-resource" + path)
        guard resource.resource == resourceURL.absoluteString, resource.protected,
              let issuer = resource.authorization_servers.first, APIClient.https(issuer),
              issuer.query == nil
        else { throw Failure.configuration }

        let metadata: Metadata = try await api.decode(issuer.appendingPathComponent(".well-known/oauth-authorization-server"))
        guard metadata.issuer == issuer,
              [metadata.registration_endpoint, metadata.authorization_endpoint, metadata.token_endpoint]
              .allSatisfy({ Self.sameOrigin($0, issuer) && APIClient.https($0) })
        else { throw Failure.configuration }
        struct Client: Decodable { let client_id: String }
        struct Registration: Encodable {
            let client_name = "Uchiva iPhone"
            let redirect_uris: [String]
            let grant_types = ["authorization_code"]
            let response_types = ["code"]
            let token_endpoint_auth_method = "none"
        }
        let client: Client = try await api.decode(
            metadata.registration_endpoint,
            body: JSONEncoder().encode(Registration(redirect_uris: [redirect.absoluteString]))
        )
        let state = Self.randomValue()
        let verifier = Self.randomValue()
        let challenge = Self.base64URL(Data(SHA256.hash(data: Data(verifier.utf8))))
        let common = [
            URLQueryItem(name: "client_id", value: client.client_id),
            URLQueryItem(name: "redirect_uri", value: redirect.absoluteString),
            URLQueryItem(name: "resource", value: resourceURL.absoluteString),
        ]
        guard var authorization = URLComponents(url: metadata.authorization_endpoint, resolvingAgainstBaseURL: false)
        else { throw Failure.configuration }
        authorization.queryItems = (authorization.queryItems ?? []) + common + [
            URLQueryItem(name: "response_type", value: "code"),
            URLQueryItem(name: "state", value: state),
            URLQueryItem(name: "code_challenge", value: challenge),
            URLQueryItem(name: "code_challenge_method", value: "S256"),
        ]
        guard let authorizationURL = authorization.url else { throw Failure.configuration }

        let callback = try await authorize(authorizationURL)
        let code = try Self.callbackCode(callback, redirect: redirect, state: state)
        struct Token: Decodable { let access_token: String }
        let token: Token = try await api.decode(
            metadata.token_endpoint,
            body: Self.form(common + [
                URLQueryItem(name: "grant_type", value: "authorization_code"),
                URLQueryItem(name: "code", value: code),
                URLQueryItem(name: "code_verifier", value: verifier),
            ]),
            contentType: "application/x-www-form-urlencoded"
        )
        guard !token.access_token.isEmpty else { throw Failure.callback }
        return token.access_token
    }

    static func callbackCode(_ callback: URL, redirect: URL, state: String) throws -> String {
        guard var parts = URLComponents(url: callback, resolvingAgainstBaseURL: false) else { throw Failure.callback }
        let items = parts.queryItems ?? []
        parts.query = nil
        guard parts.url == redirect,
              items.filter({ $0.name == "state" }).map(\.value) == [state],
              !items.contains(where: { $0.name == "error" }),
              case let codes = items.filter({ $0.name == "code" }),
              codes.count == 1, let code = codes.first?.value, !code.isEmpty
        else { throw Failure.callback }
        return code
    }

    private func authorize(_ url: URL) async throws -> URL {
        guard let scheme = redirect.scheme,
              let window = UIApplication.shared.connectedScenes
              .compactMap({ $0 as? UIWindowScene })
              .filter({ $0.activationState == .foregroundActive })
              .compactMap(\.keyWindow).first
        else { throw Failure.configuration }
        anchor = window
        defer {
            browser = nil
            anchor = nil
        }
        return try await withCheckedThrowingContinuation { continuation in
            let session = ASWebAuthenticationSession(url: url, callback: .customScheme(scheme)) { callback, error in
                if let callback {
                    continuation.resume(returning: callback)
                } else if (error as? ASWebAuthenticationSessionError)?.code == .canceledLogin {
                    continuation.resume(throwing: Failure.canceled)
                } else {
                    continuation.resume(throwing: Failure.callback)
                }
            }
            session.presentationContextProvider = self
            if session.start() {
                browser = session
            } else {
                continuation.resume(throwing: Failure.configuration)
            }
        }
    }

    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        anchor ?? ASPresentationAnchor()
    }

    private static func sameOrigin(_ first: URL, _ second: URL) -> Bool {
        first.scheme == second.scheme && first.host == second.host && (first.port ?? 443) == (second.port ?? 443)
    }

    private static func randomValue() -> String {
        var entropy = SystemRandomNumberGenerator()
        return base64URL(Data((0..<32).map { _ in UInt8.random(in: .min ... .max, using: &entropy) }))
    }

    private static func base64URL(_ data: Data) -> String {
        data.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }

    static func form(_ fields: [URLQueryItem]) -> Data {
        let unreserved = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
        let fields = fields.map { field in
            let name = field.name.addingPercentEncoding(withAllowedCharacters: unreserved) ?? ""
            let value = (field.value ?? "").addingPercentEncoding(withAllowedCharacters: unreserved) ?? ""
            return "\(name)=\(value)"
        }
        return Data(fields.joined(separator: "&").utf8)
    }
}
