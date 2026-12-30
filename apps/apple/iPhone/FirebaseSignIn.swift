import AuthenticationServices
import CryptoKit
import FirebaseAuth
import FirebaseCore
import GoogleSignIn
import Security
import UIKit
import UchivaCore

@MainActor
protocol FirebaseProofProvider {
    func proof(for provider: SocialProvider) async throws -> String?
    func clear()
}

enum SocialProvider { case google, apple }

/// The Firebase credential is exchanged once for an Uchiva session; only the
/// Uchiva credentials are retained by the session store.
@MainActor
final class FirebaseSignIn: NSObject, FirebaseProofProvider, ASAuthorizationControllerDelegate, ASAuthorizationControllerPresentationContextProviding {
    private var appleController: ASAuthorizationController?
    private var appleResult: CheckedContinuation<ASAuthorizationAppleIDCredential?, Error>?
    private var appleWindow: UIWindow?

    private func configuredAuth() -> Auth {
        if FirebaseApp.app() == nil { FirebaseApp.configure() }
        let auth = Auth.auth()
        auth.customAuthDomain = "auth.uchiva.vhonta.dev"
        return auth
    }

    func proof(for provider: SocialProvider) async throws -> String? {
        let auth = configuredAuth()
        defer { clear() }
        do {
            let credential: AuthCredential
            switch provider {
            case .google:
                guard let id = FirebaseApp.app()?.options.clientID, let window = activeWindow,
                      var presenter = window.rootViewController else { throw unavailable }
                while let next = presenter.presentedViewController { presenter = next }
                GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: id)
                let result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presenter)
                guard let token = result.user.idToken?.tokenString else { throw unavailable }
                credential = GoogleAuthProvider.credential(withIDToken: token, accessToken: result.user.accessToken.tokenString)
            case .apple:
                let nonce = try Self.nonce()
                guard let result = try await authorizeApple(nonce: nonce) else { return nil }
                guard let data = result.identityToken, let token = String(data: data, encoding: .utf8) else { throw unavailable }
                credential = OAuthProvider.appleCredential(withIDToken: token, rawNonce: nonce, fullName: result.fullName)
            }
            let result = try await auth.signIn(with: credential)
            return try await result.user.getIDToken(forcingRefresh: false)
        } catch let error as NSError where error.domain == kGIDSignInErrorDomain && error.code == -5 {
            return nil
        } catch let error as APIError {
            throw error
        } catch {
            throw APIError(
                status: 0,
                code: nil,
                message: "Could not complete sign-in. If the account is linked to another provider, use that provider or contact Uchiva support.",
                messageKey: "client.sign_in_failed"
            )
        }
    }

    func clear() {
        if FirebaseApp.app() != nil { try? Auth.auth().signOut() }
        GIDSignIn.sharedInstance.signOut()
    }

    private var unavailable: APIError {
        APIError(
            status: 0,
            code: nil,
            message: "Sign-in is unavailable. Try again.",
            messageKey: "client.sign_in_unavailable"
        )
    }

    private var activeWindow: UIWindow? {
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
            .filter { $0.activationState == .foregroundActive }
            .flatMap(\.windows).first { $0.isKeyWindow }
    }

    static func nonce() throws -> String {
        var bytes = [UInt8](repeating: 0, count: 32)
        guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
            throw CocoaError(.coderInvalidValue)
        }
        return bytes.map { String(format: "%02x", $0) }.joined()
    }

    static func digest(_ nonce: String) -> String {
        SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    private func authorizeApple(nonce: String) async throws -> ASAuthorizationAppleIDCredential? {
        guard let window = activeWindow, appleResult == nil else { throw unavailable }
        let request = ASAuthorizationAppleIDProvider().createRequest()
        request.requestedScopes = [.email, .fullName]
        request.nonce = Self.digest(nonce)
        let controller = ASAuthorizationController(authorizationRequests: [request])
        controller.delegate = self
        controller.presentationContextProvider = self
        appleController = controller
        appleWindow = window
        return try await withCheckedThrowingContinuation { continuation in
            appleResult = continuation
            controller.performRequests()
        }
    }

    func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        // The window is retained for the whole authorization attempt.
        appleWindow ?? ASPresentationAnchor()
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization) {
        if let result = authorization.credential as? ASAuthorizationAppleIDCredential {
            finishApple(.success(result))
        } else {
            finishApple(.failure(unavailable))
        }
    }

    func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: any Error) {
        if (error as? ASAuthorizationError)?.code == .canceled { finishApple(.success(nil)) }
        else { finishApple(.failure(error)) }
    }

    private func finishApple(_ result: Result<ASAuthorizationAppleIDCredential?, Error>) {
        let continuation = appleResult
        appleResult = nil
        appleController = nil
        appleWindow = nil
        continuation?.resume(with: result)
    }
}
