import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

public extension Color {
    init(uchiva rgb: UInt32) {
        self.init(
            red: Double((rgb >> 16) & 255) / 255,
            green: Double((rgb >> 8) & 255) / 255,
            blue: Double(rgb & 255) / 255
        )
    }

    init(uchivaLight light: UInt32, dark: UInt32) {
        #if canImport(UIKit) && !os(watchOS)
        self.init(uiColor: UIColor { traits in
            let rgb = traits.userInterfaceStyle == .dark ? dark : light
            return UIColor(
                red: CGFloat((rgb >> 16) & 255) / 255,
                green: CGFloat((rgb >> 8) & 255) / 255,
                blue: CGFloat(rgb & 255) / 255,
                alpha: 1
            )
        })
        #elseif os(watchOS)
        self.init(uchiva: dark)
        #else
        self.init(uchiva: light)
        #endif
    }
}

public enum UchivaColor {
    public static let panel = Color(uchivaLight: UchivaTokens.panel, dark: UchivaTokens.Dark.panel)
    public static let surface = Color(uchivaLight: UchivaTokens.card, dark: UchivaTokens.Dark.surface)
    public static let card = Color(uchivaLight: UchivaTokens.card, dark: UchivaTokens.Dark.card)
    public static let secondary = Color(uchivaLight: UchivaTokens.secondary, dark: UchivaTokens.Dark.secondary)
    public static let text = Color(uchivaLight: UchivaTokens.text, dark: UchivaTokens.Dark.text)
    public static let mutedText = Color(uchivaLight: UchivaTokens.mutedText, dark: UchivaTokens.Dark.mutedText)
    public static let border = Color(uchivaLight: UchivaTokens.border, dark: UchivaTokens.Dark.border)
    public static let action = Color(uchivaLight: UchivaTokens.action, dark: UchivaTokens.Dark.action)
    public static let actionText = Color(uchivaLight: UchivaTokens.actionText, dark: UchivaTokens.Dark.actionText)
    public static let rose = Color(uchivaLight: UchivaTokens.rose, dark: UchivaTokens.Dark.rose)
    public static let danger = Color(uchivaLight: UchivaTokens.danger, dark: UchivaTokens.Dark.danger)

    public static let openBg = Color(uchivaLight: UchivaTokens.open, dark: UchivaTokens.Dark.open)
    public static let openFg = Color(uchivaLight: UchivaTokens.openText, dark: UchivaTokens.Dark.openText)
    public static let liveBg = Color(uchivaLight: UchivaTokens.live, dark: UchivaTokens.Dark.live)
    public static let liveFg = Color(uchivaLight: UchivaTokens.liveText, dark: UchivaTokens.Dark.liveText)
    public static let finishedBg = Color(uchivaLight: UchivaTokens.finished, dark: UchivaTokens.Dark.finished)
    public static let finishedFg = Color(uchivaLight: UchivaTokens.finishedText, dark: UchivaTokens.Dark.finishedText)
    public static let endedBg = Color(uchivaLight: UchivaTokens.ended, dark: UchivaTokens.Dark.ended)
    public static let endedFg = Color(uchivaLight: UchivaTokens.endedText, dark: UchivaTokens.Dark.endedText)
    public static let abandonedBg = Color(uchivaLight: UchivaTokens.abandoned, dark: UchivaTokens.Dark.abandoned)
    public static let abandonedFg = Color(uchivaLight: UchivaTokens.abandonedText, dark: UchivaTokens.Dark.abandonedText)

    public static let chartFirst = Color(uchivaLight: UchivaTokens.chartFirst, dark: UchivaTokens.Dark.chartFirst)
    public static let chartSecond = Color(uchivaLight: UchivaTokens.chartSecond, dark: UchivaTokens.Dark.chartSecond)
    public static let chartAxis = Color(uchivaLight: UchivaTokens.chartAxis, dark: UchivaTokens.Dark.chartAxis)
    public static let chartGrid = Color(uchivaLight: UchivaTokens.chartGrid, dark: UchivaTokens.Dark.chartGrid)
    public static let chartTie = Color(uchivaLight: UchivaTokens.chartTie, dark: UchivaTokens.Dark.chartTie)
    public static let chartSelection = Color(uchivaLight: UchivaTokens.chartSelection, dark: UchivaTokens.Dark.chartSelection)

    public static func playerTint(_ index: Int) -> Color {
        let count = min(UchivaTokens.playerTints.count, UchivaTokens.Dark.playerTints.count)
        let safe = count > 0 ? abs(index) % count : 0
        return Color(
            uchivaLight: UchivaTokens.playerTints[safe],
            dark: UchivaTokens.Dark.playerTints[safe]
        )
    }
}

public enum UchivaFont {
    public static func score(_ size: CGFloat, relativeTo style: Font.TextStyle = .largeTitle) -> Font {
        .custom("BarlowCondensed-Bold", size: size, relativeTo: style)
    }

    public static func timer(_ size: CGFloat, relativeTo style: Font.TextStyle = .headline) -> Font {
        .custom("BarlowCondensed-SemiBold", size: size, relativeTo: style)
    }

    public static func heading(_ size: CGFloat, relativeTo style: Font.TextStyle = .title2) -> Font {
        .custom("PlusJakartaSans-Bold", size: size, relativeTo: style)
    }

    public static func subheading(_ size: CGFloat, relativeTo style: Font.TextStyle = .headline) -> Font {
        .custom("PlusJakartaSans-SemiBold", size: size, relativeTo: style)
    }
}
