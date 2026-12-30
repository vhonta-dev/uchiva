import Foundation
import Observation

public enum AppLanguage: String, CaseIterable, Identifiable, Codable, Hashable, Sendable {
    case en
    case uk
    case cs
    case sk
    case pl
    case de
    case fr
    case es

    public var id: String { rawValue }

    public var code: String { rawValue }

    public var nativeName: String {
        switch self {
        case .en: "English"
        case .uk: "Українська"
        case .cs: "Čeština"
        case .sk: "Slovenčina"
        case .pl: "Polski"
        case .de: "Deutsch"
        case .fr: "Français"
        case .es: "Español"
        }
    }

    public var flag: String {
        switch self {
        case .en: "🇬🇧"
        case .uk: "🇺🇦"
        case .cs: "🇨🇿"
        case .sk: "🇸🇰"
        case .pl: "🇵🇱"
        case .de: "🇩🇪"
        case .fr: "🇫🇷"
        case .es: "🇪🇸"
        }
    }

    public var locale: Locale {
        Locale(identifier: rawValue)
    }

    public static func match(_ identifier: String) -> AppLanguage? {
        let normalized = identifier
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
            .replacingOccurrences(of: "_", with: "-")
        guard !normalized.isEmpty else { return nil }
        if let exact = AppLanguage(rawValue: normalized) {
            return exact
        }
        guard let primary = normalized.split(separator: "-").first else { return nil }
        return AppLanguage(rawValue: String(primary))
    }

    public static func resolve(preferredLanguages: [String] = Locale.preferredLanguages) -> AppLanguage {
        for tag in preferredLanguages {
            if let matched = match(tag) {
                return matched
            }
        }
        return .en
    }

    public static func resolve(
        preference: AppLanguage?,
        preferredLanguages: [String] = Locale.preferredLanguages
    ) -> AppLanguage {
        preference ?? resolve(preferredLanguages: preferredLanguages)
    }
}

@MainActor
@Observable
public final class LocaleStore {
    public static let shared = LocaleStore()
    public static let storageKey = "uchiva.appLanguage"

    private let defaults: UserDefaults
    private let preferredLanguagesProvider: () -> [String]
    private var systemRevision = 0
    public private(set) var selectedLanguage: AppLanguage?

    public var effectiveLanguage: AppLanguage {
        _ = systemRevision
        return AppLanguage.resolve(
            preference: selectedLanguage,
            preferredLanguages: preferredLanguagesProvider()
        )
    }

    public var effectiveLocale: Locale {
        effectiveLanguage.locale
    }

    public var currentFlag: String {
        effectiveLanguage.flag
    }

    public init(
        defaults: UserDefaults = .standard,
        preferredLanguages: @escaping () -> [String] = { Locale.preferredLanguages }
    ) {
        self.defaults = defaults
        self.preferredLanguagesProvider = preferredLanguages
        self.selectedLanguage = defaults.string(forKey: Self.storageKey).flatMap(AppLanguage.init(rawValue:))
    }

    public func select(_ language: AppLanguage?) {
        guard selectedLanguage != language else { return }
        selectedLanguage = language
        if let language {
            defaults.set(language.rawValue, forKey: Self.storageKey)
        } else {
            defaults.removeObject(forKey: Self.storageKey)
        }
    }

    public func refreshSystemLocale() {
        systemRevision &+= 1
    }
}
