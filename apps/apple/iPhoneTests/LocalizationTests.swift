import Foundation
import UchivaCore
import XCTest
@testable import Uchiva

@MainActor
final class LocalizationTests: XCTestCase {
    func testAllEightLanguagesResolveFromCompiledStringCatalog() {
        let expectedTabs: [AppLanguage: String] = [
            .en: "Competitions",
            .uk: "Змагання",
            .cs: "Soutěže",
            .sk: "Súťaže",
            .pl: "Turnieje",
            .de: "Wettbewerbe",
            .fr: "Compétitions",
            .es: "Competiciones",
        ]

        for language in AppLanguage.allCases {
            let value = localized("tab.competitions", locale: language.locale)
            XCTAssertEqual(value, expectedTabs[language], "Expected localized tab title for \(language.code)")
        }
    }

    func testPluralizationAcrossSlavicAndNonSlavicLanguages() {
        // English
        XCTAssertEqual(localized("comp.detail.wins \(1)", locale: AppLanguage.en.locale), "1 win")
        XCTAssertEqual(localized("comp.detail.wins \(2)", locale: AppLanguage.en.locale), "2 wins")
        XCTAssertEqual(localized("comp.detail.wins \(5)", locale: AppLanguage.en.locale), "5 wins")

        // Ukrainian (1 -> one, 2 -> few, 5 -> many, 21 -> one)
        XCTAssertEqual(localized("comp.detail.wins \(1)", locale: AppLanguage.uk.locale), "1 перемога")
        XCTAssertEqual(localized("comp.detail.wins \(2)", locale: AppLanguage.uk.locale), "2 перемоги")
        XCTAssertEqual(localized("comp.detail.wins \(5)", locale: AppLanguage.uk.locale), "5 перемог")
        XCTAssertEqual(localized("comp.detail.wins \(21)", locale: AppLanguage.uk.locale), "21 перемога")

        // Czech (1 -> one, 2 -> few, 5 -> many)
        XCTAssertEqual(localized("comp.detail.wins \(1)", locale: AppLanguage.cs.locale), "1 výhra")
        XCTAssertEqual(localized("comp.detail.wins \(2)", locale: AppLanguage.cs.locale), "2 výhry")
        XCTAssertEqual(localized("comp.detail.wins \(5)", locale: AppLanguage.cs.locale), "5 výher")

        // Slovak (1 -> one, 2 -> few, 5 -> many)
        XCTAssertEqual(localized("comp.detail.wins \(1)", locale: AppLanguage.sk.locale), "1 výhra")
        XCTAssertEqual(localized("comp.detail.wins \(2)", locale: AppLanguage.sk.locale), "2 výhry")
        XCTAssertEqual(localized("comp.detail.wins \(5)", locale: AppLanguage.sk.locale), "5 výhier")

        // Polish (1 -> one, 2 -> few, 5 -> many)
        XCTAssertEqual(localized("comp.detail.wins \(1)", locale: AppLanguage.pl.locale), "1 wygrana")
        XCTAssertEqual(localized("comp.detail.wins \(2)", locale: AppLanguage.pl.locale), "2 wygrane")
        XCTAssertEqual(localized("comp.detail.wins \(5)", locale: AppLanguage.pl.locale), "5 wygranych")

        // German, French, Spanish
        XCTAssertEqual(localized("comp.detail.wins \(1)", locale: AppLanguage.de.locale), "1 Sieg")
        XCTAssertEqual(localized("comp.detail.wins \(2)", locale: AppLanguage.de.locale), "2 Siege")
        XCTAssertEqual(localized("comp.detail.wins \(1)", locale: AppLanguage.fr.locale), "1 victoire")
        XCTAssertEqual(localized("comp.detail.wins \(2)", locale: AppLanguage.fr.locale), "2 victoires")
        XCTAssertEqual(localized("comp.detail.wins \(1)", locale: AppLanguage.es.locale), "1 victoria")
        XCTAssertEqual(localized("comp.detail.wins \(2)", locale: AppLanguage.es.locale), "2 victorias")
    }

    func testAPIErrorPrefersMessageKeyThenCodeThenLocalizedGeneric() {
        let avatarError = APIError(
            status: 400,
            code: "INVALID_AVATAR",
            message: "Choose a supported photo under 24 megapixels.",
            messageKey: "avatar.unsupported",
            params: ["maxMegapixels": .int(24)]
        )
        XCTAssertEqual(avatarError.localizedMessage(locale: AppLanguage.en.locale), "Choose a supported photo under 24 megapixels.")
        XCTAssertEqual(avatarError.localizedMessage(locale: AppLanguage.uk.locale), "Оберіть підтримуване фото менше 24 мегапікселів.")
        XCTAssertEqual(avatarError.localizedMessage(locale: AppLanguage.cs.locale), "Vyberte podporovanou fotku do 24 megapixelů.")

        let codeOnly = APIError(status: 409, code: "COMPETITION_ENDED", message: "The competition has ended.")
        XCTAssertEqual(codeOnly.localizedMessage(locale: AppLanguage.de.locale), "Der Wettbewerb wurde beendet.")
        XCTAssertEqual(codeOnly.localizedMessage(locale: AppLanguage.fr.locale), "La compétition est terminée.")

        let unknown = APIError(status: 500, code: "FUTURE_UNKNOWN_CODE", message: "Raw internal prose")
        XCTAssertEqual(unknown.localizedMessage(locale: AppLanguage.es.locale), "El servidor no pudo completar la solicitud. Inténtalo de nuevo.")
        XCTAssertEqual(unknown.localizedMessage(locale: AppLanguage.pl.locale), "Serwer nie mógł zrealizować żądania. Spróbuj ponownie.")
    }

    func testWinTrendsParsesPosixAndFormatsInActiveLocale() {
        let monthTrend = StatsTrend(period: "2026-03", games: 4, wins: .init(v: 3, o: 1), points: .init(v: 40, o: 30))
        let enLabel = monthTrend.label(locale: AppLanguage.en.locale)
        let ukLabel = monthTrend.label(locale: AppLanguage.uk.locale)
        let csLabel = monthTrend.label(locale: AppLanguage.cs.locale)

        XCTAssertNotEqual(enLabel, "2026-03")
        XCTAssertNotEqual(ukLabel, enLabel)
        XCTAssertNotEqual(csLabel, enLabel)

        let weekTrend = StatsTrend(period: "2026-W12", games: 2, wins: .init(v: 1, o: 1), points: .init(v: 20, o: 19))
        let enWeek = weekTrend.label(locale: AppLanguage.en.locale)
        let ukWeek = weekTrend.label(locale: AppLanguage.uk.locale)
        XCTAssertNotEqual(enWeek, "2026-W12")
        XCTAssertNotEqual(ukWeek, enWeek)
    }

    func testCorrectionUsesStructuredKindBeforeLegacyLabel() {
        let structured = CompetitionGame.Correction(
            targetId: "c1",
            label: "Point for Maya",
            kind: "award_point",
            playerName: "Maya"
        )
        XCTAssertEqual(structured.localizedLabel(locale: AppLanguage.uk.locale), "Очко для Maya")
        XCTAssertEqual(structured.localizedLabel(locale: AppLanguage.cs.locale), "Bod pro Maya")

        let abandon = CompetitionGame.Correction(
            targetId: "c2",
            label: "Abandon game",
            kind: "abandon",
            playerName: nil
        )
        XCTAssertEqual(abandon.localizedLabel(locale: AppLanguage.de.locale), "Spiel abbrechen")

        let legacy = CompetitionGame.Correction(targetId: "c3", label: "Point for Alex")
        XCTAssertEqual(legacy.localizedLabel(locale: AppLanguage.fr.locale), "Point pour Alex")
    }

    func testLiveActivityExtensionBundleResolvesAllEightLanguages() throws {
        guard let plugInsURL = Bundle.main.builtInPlugInsURL else {
            XCTFail("Missing builtInPlugInsURL on test host")
            return
        }
        let extensionURL = plugInsURL.appendingPathComponent("UchivaLiveActivity.appex")
        guard let extensionBundle = Bundle(url: extensionURL) else {
            XCTFail("Could not load UchivaLiveActivity.appex bundle at \(extensionURL.path)")
            return
        }

        let expectedSwitchHands: [AppLanguage: String] = [
            .en: "Switch hands",
            .uk: "Зміна рук",
            .cs: "Vyměňte ruce",
            .sk: "Vymeňte ruky",
            .pl: "Zmień ręce",
            .de: "Handwechsel",
            .fr: "Changez de main",
            .es: "Cambio de mano",
        ]
        for language in AppLanguage.allCases {
            let value = localized("live.switch_hands", locale: language.locale, bundle: extensionBundle)
            XCTAssertEqual(value, expectedSwitchHands[language], "Expected LiveActivity translation for \(language.code)")
        }
    }
}
