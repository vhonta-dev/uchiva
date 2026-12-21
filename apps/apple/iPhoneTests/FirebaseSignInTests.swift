import XCTest
@testable import Uchiva

@MainActor
final class FirebaseSignInTests: XCTestCase {
    func testAppleNonceIsRandomAndHashed() throws {
        let first = try FirebaseSignIn.nonce()
        let second = try FirebaseSignIn.nonce()
        XCTAssertEqual(first.count, 64)
        XCTAssertNotEqual(first, second)
        XCTAssertEqual(FirebaseSignIn.digest("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
    }
}
