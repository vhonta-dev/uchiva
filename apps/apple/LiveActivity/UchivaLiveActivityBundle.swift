import ActivityKit
import SwiftUI
import UchivaCore
import WidgetKit

@main
struct UchivaLiveActivityBundle: WidgetBundle {
    var body: some Widget {
        UchivaScoreLiveActivity()
    }
}

struct UchivaScoreLiveActivity: Widget {
    private let ink = Color(uchiva: UchivaTokens.Dark.text)
    private let muted = Color(uchiva: UchivaTokens.Dark.mutedText)
    private let rose = Color(uchiva: UchivaTokens.rose)
    private let cobalt = Color(uchiva: UchivaTokens.Dark.chartSecond)
    private let gold = Color(uchiva: UchivaTokens.Dark.liveText)
    private let bannerBg = Color(uchiva: 0x0E1729)

    var body: some WidgetConfiguration {
        ActivityConfiguration(for: UchivaLiveActivityAttributes.self) { context in
            let locale = resolveLiveActivityLocale(languageCode: context.state.languageCode)
            lockScreenBanner(context: context, locale: locale)
                .environment(\.locale, locale)
                .widgetURL(context.attributes.deepLinkURL)
                .activityBackgroundTint(bannerBg.opacity(0.92))
                .activitySystemActionForegroundColor(ink)
        } dynamicIsland: { context in
            let locale = resolveLiveActivityLocale(languageCode: context.state.languageCode)
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    expandedPlayerColumn(
                        name: context.state.firstPlayerName,
                        serves: context.state.servingIndex == 0 && !context.state.isFinished,
                        servesRemaining: context.state.servesRemaining,
                        servesTotal: context.state.servesTotal,
                        accent: rose,
                        alignment: .leading,
                        target: context.attributes.target,
                        locale: locale
                    )
                    .padding(.leading, 4)
                }

                DynamicIslandExpandedRegion(.trailing) {
                    expandedPlayerColumn(
                        name: context.state.secondPlayerName,
                        serves: context.state.servingIndex == 1 && !context.state.isFinished,
                        servesRemaining: context.state.servesRemaining,
                        servesTotal: context.state.servesTotal,
                        accent: cobalt,
                        alignment: .trailing,
                        target: context.attributes.target,
                        locale: locale
                    )
                    .padding(.trailing, 4)
                }

                DynamicIslandExpandedRegion(.center) {
                    HStack(alignment: .firstTextBaseline, spacing: 6) {
                        Text("\(context.state.firstScore)")
                            .font(UchivaFont.score(42, relativeTo: .largeTitle))
                            .monospacedDigit()
                            .foregroundStyle(ink)
                            .contentTransition(.numericText())
                        Text("–")
                            .font(UchivaFont.score(26, relativeTo: .title2))
                            .foregroundStyle(muted)
                        Text("\(context.state.secondScore)")
                            .font(UchivaFont.score(42, relativeTo: .largeTitle))
                            .monospacedDigit()
                            .foregroundStyle(Color(uchiva: 0x93C5FD))
                            .contentTransition(.numericText())
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                }

                DynamicIslandExpandedRegion(.bottom) {
                    VStack(spacing: 8) {
                        HStack {
                            Text(context.attributes.competitionName)
                                .font(.caption.weight(.semibold))
                                .foregroundStyle(muted)
                                .lineLimit(1)
                            Spacer(minLength: 8)
                            expandedStatusBadge(context: context, locale: locale)
                        }
                        progressBar(
                            first: context.state.firstScore,
                            second: context.state.secondScore,
                            target: context.attributes.target
                        )
                    }
                    .padding(.horizontal, 4)
                    .padding(.top, 2)
                }
            } compactLeading: {
                HStack(spacing: 5) {
                    if !context.state.isFinished && context.state.servingIndex == 0 {
                        Circle()
                            .fill(rose)
                            .frame(width: 7, height: 7)
                    } else if context.state.isMatchPoint && !context.state.isFinished {
                        Circle()
                            .fill(gold)
                            .frame(width: 6, height: 6)
                    }
                    Text("\(context.state.firstScore)")
                        .font(UchivaFont.score(20, relativeTo: .headline))
                        .monospacedDigit()
                        .foregroundStyle(ink)
                        .contentTransition(.numericText())
                }
                .padding(.leading, 4)
            } compactTrailing: {
                HStack(spacing: 5) {
                    Text("\(context.state.secondScore)")
                        .font(UchivaFont.score(20, relativeTo: .headline))
                        .monospacedDigit()
                        .foregroundStyle(Color(uchiva: 0x93C5FD))
                        .contentTransition(.numericText())
                    if !context.state.isFinished && context.state.servingIndex == 1 {
                        Circle()
                            .fill(cobalt)
                            .frame(width: 7, height: 7)
                    }
                }
                .padding(.trailing, 4)
            } minimal: {
                Text("\(context.state.firstScore)·\(context.state.secondScore)")
                    .font(UchivaFont.score(14, relativeTo: .caption))
                    .monospacedDigit()
                    .foregroundStyle(context.state.servingIndex == 1 ? Color(uchiva: 0x93C5FD) : ink)
                    .lineLimit(1)
                    .minimumScaleFactor(0.7)
            }
            .widgetURL(context.attributes.deepLinkURL)
            .keylineTint(context.state.servingIndex == 1 ? cobalt : rose)
        }
    }

    private func lockScreenBanner(
        context: ActivityViewContext<UchivaLiveActivityAttributes>,
        locale: Locale
    ) -> some View {
        VStack(spacing: 10) {
            HStack {
                Text(liveLocalized("live.header.to \(context.attributes.competitionName) \(context.attributes.target)", locale: locale))
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(muted)
                    .lineLimit(1)
                Spacer(minLength: 8)
                expandedStatusBadge(context: context, locale: locale)
            }

            HStack(alignment: .center, spacing: 10) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(context.state.firstPlayerName)
                        .font(UchivaFont.heading(16, relativeTo: .headline))
                        .foregroundStyle(ink)
                        .lineLimit(1)
                    servePipsRow(
                        serves: context.state.servingIndex == 0 && !context.state.isFinished,
                        remaining: context.state.servesRemaining,
                        total: context.state.servesTotal,
                        accent: rose,
                        alignment: .leading,
                        locale: locale
                    )
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                HStack(alignment: .firstTextBaseline, spacing: 7) {
                    Text("\(context.state.firstScore)")
                        .font(UchivaFont.score(46, relativeTo: .largeTitle))
                        .monospacedDigit()
                        .foregroundStyle(ink)
                        .contentTransition(.numericText())
                    Text("–")
                        .font(UchivaFont.score(30, relativeTo: .title2))
                        .foregroundStyle(muted)
                    Text("\(context.state.secondScore)")
                        .font(UchivaFont.score(46, relativeTo: .largeTitle))
                        .monospacedDigit()
                        .foregroundStyle(Color(uchiva: 0x93C5FD))
                        .contentTransition(.numericText())
                }
                .lineLimit(1)
                .minimumScaleFactor(0.7)

                VStack(alignment: .trailing, spacing: 4) {
                    Text(context.state.secondPlayerName)
                        .font(UchivaFont.heading(16, relativeTo: .headline))
                        .foregroundStyle(context.state.servingIndex == 1 ? ink : muted)
                        .lineLimit(1)
                    servePipsRow(
                        serves: context.state.servingIndex == 1 && !context.state.isFinished,
                        remaining: context.state.servesRemaining,
                        total: context.state.servesTotal,
                        accent: cobalt,
                        alignment: .trailing,
                        locale: locale
                    )
                }
                .frame(maxWidth: .infinity, alignment: .trailing)
            }

            progressBar(
                first: context.state.firstScore,
                second: context.state.secondScore,
                target: context.attributes.target
            )
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 14)
    }

    private func expandedPlayerColumn(
        name: String,
        serves: Bool,
        servesRemaining: Int,
        servesTotal: Int,
        accent: Color,
        alignment: HorizontalAlignment,
        target: Int,
        locale: Locale
    ) -> some View {
        VStack(alignment: alignment, spacing: 4) {
            Text(name)
                .font(UchivaFont.heading(15, relativeTo: .headline))
                .foregroundStyle(serves ? ink : muted)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
            if serves {
                servePipsRow(
                    serves: true,
                    remaining: servesRemaining,
                    total: servesTotal,
                    accent: accent,
                    alignment: alignment,
                    locale: locale
                )
            } else {
                Text(liveLocalized("live.to \(target)", locale: locale))
                    .font(.caption2.weight(.medium))
                    .foregroundStyle(muted.opacity(0.7))
            }
        }
        .frame(maxWidth: .infinity, alignment: alignment == .leading ? .leading : .trailing)
    }

    private func servePipsRow(
        serves: Bool,
        remaining: Int,
        total: Int,
        accent: Color,
        alignment: HorizontalAlignment,
        locale: Locale
    ) -> some View {
        HStack(spacing: 4) {
            if serves {
                let count = max(1, min(total, 5))
                if alignment == .trailing {
                    Text(liveLocalized("live.serves", locale: locale))
                        .font(.system(size: 9.5, weight: .bold))
                        .foregroundStyle(accent)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
                ForEach(0..<count, id: \.self) { index in
                    Circle()
                        .fill(index < remaining ? accent : ink.opacity(0.28))
                        .frame(width: 5.5, height: 5.5)
                }
                if alignment == .leading {
                    Text(liveLocalized("live.serves", locale: locale))
                        .font(.system(size: 9.5, weight: .bold))
                        .foregroundStyle(accent)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                }
            }
        }
        .frame(height: 12)
    }

    private func resolvedResult(
        for state: UchivaLiveActivityAttributes.ContentState,
        locale: Locale
    ) -> String? {
        if let kind = state.finishKind {
            switch kind {
            case "winner":
                if let winnerName = state.winnerName, !winnerName.isEmpty {
                    return liveLocalized("live.result.wins \(winnerName)", locale: locale)
                }
                return liveLocalized("live.result.finished", locale: locale)
            case "tied":
                return liveLocalized("live.result.tied", locale: locale)
            case "abandoned":
                return liveLocalized("live.result.abandoned", locale: locale)
            default:
                return liveLocalized("live.result.finished", locale: locale)
            }
        }
        return state.resultText
    }

    @ViewBuilder
    private func expandedStatusBadge(
        context: ActivityViewContext<UchivaLiveActivityAttributes>,
        locale: Locale
    ) -> some View {
        if let result = resolvedResult(for: context.state, locale: locale) {
            Text(result)
                .font(.caption2.weight(.bold))
                .foregroundStyle(rose)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(rose.opacity(0.20), in: Capsule())
        } else if context.state.switchHands {
            Label(liveLocalized("live.switch_hands", locale: locale), systemImage: "arrow.left.arrow.right")
                .font(.caption2.weight(.bold))
                .foregroundStyle(Color(uchiva: 0xFF9BAB))
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(rose.opacity(0.22), in: Capsule())
        } else if context.state.isMatchPoint {
            Text(liveLocalized("live.match_point", locale: locale))
                .font(.caption2.weight(.bold))
                .foregroundStyle(gold)
                .lineLimit(1)
                .minimumScaleFactor(0.8)
                .padding(.horizontal, 8)
                .padding(.vertical, 3)
                .background(gold.opacity(0.18), in: Capsule())
        } else {
            HStack(spacing: 4) {
                Circle().fill(gold).frame(width: 5.5, height: 5.5)
                Text(context.attributes.startedAt, style: .timer)
                    .font(UchivaFont.timer(14, relativeTo: .caption))
                    .monospacedDigit()
                    .foregroundStyle(gold)
            }
        }
    }

    private func progressBar(first: Int, second: Int, target: Int) -> some View {
        let safeTarget = max(1, target)
        let p1 = min(1.0, max(0.0, Double(first) / Double(safeTarget)))
        let p2 = min(1.0, max(0.0, Double(second) / Double(safeTarget)))
        return HStack(spacing: 4) {
            GeometryReader { geo in
                ZStack(alignment: .leading) {
                    Capsule().fill(Color.white.opacity(0.10))
                    Capsule()
                        .fill(rose)
                        .frame(width: geo.size.width * p1)
                }
            }
            GeometryReader { geo in
                ZStack(alignment: .trailing) {
                    Capsule().fill(Color.white.opacity(0.10))
                    Capsule()
                        .fill(cobalt)
                        .frame(width: geo.size.width * p2)
                }
            }
        }
        .frame(height: 4)
    }
}
