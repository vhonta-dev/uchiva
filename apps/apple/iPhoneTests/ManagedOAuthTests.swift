import Foundation
import XCTest
@testable import Uchiva

@MainActor
final class ManagedOAuthTests: XCTestCase {
    private let redirect = URL(string: "dev.vhonta.uchiva.ios:/oauth/callback")!

    func testCallbackMatchesExactRedirectAndState() throws {
        let callback = try XCTUnwrap(URL(string: "\(redirect.absoluteString)?state=expected&code=ok%2B%2F"))
        let code = try ManagedOAuth.callbackCode(callback, redirect: redirect, state: "expected")
        XCTAssertEqual(code, "ok+/")
    }

    func testCallbackRejectsUnexpectedPathsAndAmbiguousProof() throws {
        for callback in [
            "dev.vhonta.uchiva.ios:/other?state=expected&code=ok",
            "\(redirect.absoluteString)?state=wrong&code=ok",
            "\(redirect.absoluteString)?state=expected&state=expected&code=ok",
            "\(redirect.absoluteString)?state=expected&code=ok&code=other",
            "\(redirect.absoluteString)?state=expected&code=",
            "\(redirect.absoluteString)?state=expected&error=access_denied",
        ] {
            let url = try XCTUnwrap(URL(string: callback))
            XCTAssertThrowsError(try ManagedOAuth.callbackCode(url, redirect: redirect, state: "expected"))
        }
    }

    func testFormEncodingPreservesOAuthValues() {
        let form = ManagedOAuth.form([.init(name: "code", value: "A+B C%")])
        XCTAssertEqual(String(decoding: form, as: UTF8.self), "code=A%2BB%20C%25")
    }
}
