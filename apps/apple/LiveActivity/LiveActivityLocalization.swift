import Foundation
import UchivaCore

func liveLocalized(_ key: String.LocalizationValue, locale: Locale, bundle: Bundle = .main) -> String {
    let resource = LocalizedStringResource(
        key,
        table: nil,
        locale: locale,
        bundle: .atURL(bundle.bundleURL)
    )
    return String(localized: resource)
}

func resolveLiveActivityLocale(languageCode: String?) -> Locale {
    if let languageCode, let matched = AppLanguage.match(languageCode) {
        return matched.locale
    }
    return AppLanguage.resolve().locale
}
