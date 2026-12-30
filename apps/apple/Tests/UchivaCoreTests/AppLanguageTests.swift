import Foundation
import Testing
import UchivaCore

@Test func appLanguageOrderNativeNamesAndFlags() {
    #expect(AppLanguage.allCases == [.en, .uk, .cs, .sk, .pl, .de, .fr, .es])
    #expect(AppLanguage.en.nativeName == "English")
    #expect(AppLanguage.en.flag == "🇬🇧")
    #expect(AppLanguage.uk.nativeName == "Українська")
    #expect(AppLanguage.uk.flag == "🇺🇦")
    #expect(AppLanguage.cs.nativeName == "Čeština")
    #expect(AppLanguage.cs.flag == "🇨🇿")
    #expect(AppLanguage.sk.nativeName == "Slovenčina")
    #expect(AppLanguage.sk.flag == "🇸🇰")
    #expect(AppLanguage.pl.nativeName == "Polski")
    #expect(AppLanguage.pl.flag == "🇵🇱")
    #expect(AppLanguage.de.nativeName == "Deutsch")
    #expect(AppLanguage.de.flag == "🇩🇪")
    #expect(AppLanguage.fr.nativeName == "Français")
    #expect(AppLanguage.fr.flag == "🇫🇷")
    #expect(AppLanguage.es.nativeName == "Español")
    #expect(AppLanguage.es.flag == "🇪🇸")
}

@Test func appLanguageMatchesRegionalVariantsAndFallsBackToEnglish() {
    #expect(AppLanguage.match("cs-CZ") == .cs)
    #expect(AppLanguage.match("uk_UA") == .uk)
    #expect(AppLanguage.match("sk-SK") == .sk)
    #expect(AppLanguage.match("pl-PL") == .pl)
    #expect(AppLanguage.match("de-AT") == .de)
    #expect(AppLanguage.match("fr-CA") == .fr)
    #expect(AppLanguage.match("es-MX") == .es)
    #expect(AppLanguage.match("en-GB") == .en)
    #expect(AppLanguage.match("en-US") == .en)
    #expect(AppLanguage.match("ja-JP") == nil)
    #expect(AppLanguage.match("") == nil)

    #expect(AppLanguage.resolve(preferredLanguages: ["ja-JP", "cs-CZ", "en-GB"]) == .cs)
    #expect(AppLanguage.resolve(preferredLanguages: ["ja-JP", "ko-KR"]) == .en)
    #expect(AppLanguage.resolve(preference: .uk, preferredLanguages: ["cs-CZ"]) == .uk)
    #expect(AppLanguage.resolve(preference: nil, preferredLanguages: ["sk-SK"]) == .sk)
}

@Test @MainActor func localeStorePersistsOverrideAndRestoresSystemDefault() {
    let suite = "AppLanguageTests-\(UUID().uuidString)"
    let defaults = UserDefaults(suiteName: suite)!
    defer { defaults.removePersistentDomain(forName: suite) }

    var systemLanguages = ["cs-CZ"]
    let store = LocaleStore(defaults: defaults, preferredLanguages: { systemLanguages })
    #expect(store.selectedLanguage == nil)
    #expect(store.effectiveLanguage == .cs)
    #expect(store.currentFlag == "🇨🇿")

    store.select(.uk)
    #expect(store.selectedLanguage == .uk)
    #expect(store.effectiveLanguage == .uk)
    #expect(store.currentFlag == "🇺🇦")

    let reloaded = LocaleStore(defaults: defaults, preferredLanguages: { systemLanguages })
    #expect(reloaded.selectedLanguage == .uk)
    #expect(reloaded.effectiveLanguage == .uk)

    reloaded.select(nil)
    #expect(reloaded.selectedLanguage == nil)
    #expect(reloaded.effectiveLanguage == .cs)

    systemLanguages = ["ja-JP"]
    reloaded.refreshSystemLocale()
    #expect(reloaded.effectiveLanguage == .en)
    #expect(reloaded.currentFlag == "🇬🇧")
}

@Test func correctionUsesKindBeforeLegacyLabel() throws {
    let structuredPoint = WatchSnapshot.Correction(
        targetId: "t1",
        label: "Custom text",
        playerId: "p1",
        kind: "award_point",
        playerName: "Maya"
    )
    #expect(structuredPoint.isAwardPoint)
    #expect(!structuredPoint.isAbandon)
    #expect(structuredPoint.resolvedPlayerName == "Maya")

    let structuredAbandon = WatchSnapshot.Correction(
        targetId: "t2",
        label: "Point for someone",
        playerId: nil,
        kind: "abandon",
        playerName: nil
    )
    #expect(!structuredAbandon.isAwardPoint)
    #expect(structuredAbandon.isAbandon)

    let legacyPoint = WatchSnapshot.Correction(targetId: "t3", label: "Point for Eli", playerId: "p2")
    #expect(legacyPoint.isAwardPoint)
    #expect(legacyPoint.resolvedPlayerName == "Eli")

    let legacyAbandon = WatchSnapshot.Correction(targetId: "t4", label: "Abandon game", playerId: nil)
    #expect(legacyAbandon.isAbandon)
    #expect(!legacyAbandon.isAwardPoint)
}

@Test func watchReplyPreservesLegacyFieldsAndDecodesStructuredErrors() throws {
    let reply = WatchReply(
        status: .rejected,
        message: "Choose a supported photo under 24 megapixels.",
        code: "INVALID_AVATAR",
        messageKey: "avatar.unsupported",
        params: ["maxMegapixels": .int(24)]
    )
    let encoded = try JSONEncoder().encode(reply)
    let decoded = try JSONDecoder().decode(WatchReply.self, from: encoded)
    #expect(decoded.version == WatchRequest.currentVersion)
    #expect(decoded.status == .rejected)
    #expect(decoded.message == "Choose a supported photo under 24 megapixels.")
    #expect(decoded.code == "INVALID_AVATAR")
    #expect(decoded.messageKey == "avatar.unsupported")
    #expect(decoded.params?["maxMegapixels"]?.intValue == 24)
}
