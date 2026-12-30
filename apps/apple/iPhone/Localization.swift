import Foundation
import SwiftUI
import UchivaCore

func localized(_ key: String.LocalizationValue, locale: Locale, bundle: Bundle = .main) -> String {
    let resource = LocalizedStringResource(
        key,
        table: nil,
        locale: locale,
        bundle: .atURL(bundle.bundleURL)
    )
    return String(localized: resource)
}

func localizedKey(_ key: String, locale: Locale, bundle: Bundle = .main) -> String {
    localized(String.LocalizationValue(key), locale: locale, bundle: bundle)
}

func currentAppLocale() -> Locale {
    let preference = UserDefaults.standard.string(forKey: LocaleStore.storageKey)
        .flatMap(AppLanguage.init(rawValue:))
    return AppLanguage.resolve(preference: preference).locale
}

@MainActor
func L(_ key: String.LocalizationValue, locale: Locale? = nil) -> String {
    localized(key, locale: locale ?? LocaleStore.shared.effectiveLocale)
}

extension ScoringMode {
    func localizedTitle(locale: Locale) -> String {
        switch self {
        case .single: localized("scoring_mode.single", locale: locale)
        case .twoWatch: localized("scoring_mode.two_watch", locale: locale)
        case .courtside: localized("scoring_mode.courtside", locale: locale)
        }
    }
}

struct SignInLanguagePicker: View {
    let localeStore: LocaleStore
    @Environment(\.locale) private var locale

    var body: some View {
        Menu {
            LanguageMenuOptions(localeStore: localeStore)
        } label: {
            HStack(spacing: 5) {
                Text(localeStore.currentFlag)
                Text(localeStore.effectiveLanguage.code.uppercased())
                    .font(.caption.weight(.bold))
                Image(systemName: "chevron.down")
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(UchivaColor.mutedText)
            }
            .foregroundStyle(UchivaColor.text)
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .uchivaGlassCapsule(interactive: true)
        }
        .accessibilityLabel(
            localized(
                "language.accessibility \(localeStore.selectedLanguage?.nativeName ?? localized("language.system", locale: locale))",
                locale: locale
            )
        )
    }
}

struct LanguageMenuOptions: View {
    let localeStore: LocaleStore
    @Environment(\.locale) private var locale

    var body: some View {
        Button {
            localeStore.select(nil)
            LiveActivityManager.shared.updateLanguage(localeStore.effectiveLanguage.code)
        } label: {
            if localeStore.selectedLanguage == nil {
                Label(
                    "\(AppLanguage.resolve().flag) \(localized("language.system", locale: locale))",
                    systemImage: "checkmark"
                )
            } else {
                Text("\(AppLanguage.resolve().flag) \(localized("language.system", locale: locale))")
            }
        }
        Divider()
        ForEach(AppLanguage.allCases) { language in
            Button {
                localeStore.select(language)
                LiveActivityManager.shared.updateLanguage(language.code)
            } label: {
                if localeStore.selectedLanguage == language {
                    Label("\(language.flag) \(language.nativeName)", systemImage: "checkmark")
                } else {
                    Text("\(language.flag) \(language.nativeName)")
                }
            }
        }
    }
}
