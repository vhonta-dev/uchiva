import Charts
import SwiftUI
import UchivaCore

struct StatsTrend: Decodable, Identifiable {
    let period: String
    let games: Int
    let wins: StatsGame.Scores
    let points: StatsGame.Scores
    var id: String { period }

    func label(locale: Locale) -> String {
        let parts = period.split(separator: "-")
        let display = DateFormatter()
        display.locale = locale
        display.timeZone = TimeZone(secondsFromGMT: 0)
        if parts.count == 2, parts[1].hasPrefix("W"), let year = Int(parts[0]), let week = Int(parts[1].dropFirst()) {
            var calendar = Calendar(identifier: .iso8601)
            calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
            if let date = calendar.date(from: DateComponents(weekday: 2, weekOfYear: week, yearForWeekOfYear: year)) {
                display.setLocalizedDateFormatFromTemplate("MMMd")
                return display.string(from: date)
            }
        } else {
            let parser = DateFormatter()
            parser.locale = Locale(identifier: "en_US_POSIX")
            parser.timeZone = TimeZone(secondsFromGMT: 0)
            parser.dateFormat = "yyyy-MM"
            if let date = parser.date(from: period) {
                display.setLocalizedDateFormatFromTemplate("MMMyy")
                return display.string(from: date)
            }
        }
        return period
    }
}

struct WinTrends: View {
    let weeks: [StatsTrend]
    let months: [StatsTrend]
    let viewer: String
    let opponent: String
    @Environment(\.locale) private var locale
    @State private var weekly = true
    private let first = UchivaColor.chartFirst
    private let second = UchivaColor.chartSecond
    private let axis = UchivaColor.chartAxis
    private let grid = UchivaColor.chartGrid

    private func wins(_ count: Int) -> String {
        localized("comp.detail.wins \(count)", locale: locale)
    }

    private func points(_ count: Int) -> String {
        localized("stats.points_count \(count)", locale: locale)
    }

    var body: some View {
        let periods = weekly ? weeks : months
        let plotted = Array(periods.suffix(12))
        VStack(alignment: .leading, spacing: 10) {
            Picker(localized("trends.period_picker", locale: locale), selection: $weekly) {
                Text(localized("trends.by_week", locale: locale)).tag(true)
                Text(localized("trends.by_month", locale: locale)).tag(false)
            }
            .pickerStyle(.segmented)
            if let latest = plotted.last {
                let totalGames = plotted.reduce(0) { $0 + $1.games }
                Text("\(localized("trends.games_count \(totalGames)", locale: locale)) · \(localized("trends.periods_shown \(plotted.count)", locale: locale))")
                    .font(.caption).foregroundStyle(axis)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 12) { legend(plotted) }
                    VStack(alignment: .leading, spacing: 4) { legend(plotted) }
                }
                groupedChart(plotted)
                Text("\(latest.label(locale: locale)) · \(viewer) \(wins(latest.wins.v)) · \(opponent) \(wins(latest.wins.o))")
                    .font(.footnote).foregroundStyle(axis)
                DisclosureGroup(localized("trends.values", locale: locale)) {
                    ForEach(Array(periods.reversed())) { period in
                        VStack(alignment: .leading, spacing: 4) {
                            Text("\(period.label(locale: locale)) · \(localized("trends.games_count \(period.games)", locale: locale))")
                                .font(.subheadline.weight(.semibold))
                            Text("\(viewer) \(wins(period.wins.v)), \(points(period.points.v)) · \(opponent) \(wins(period.wins.o)), \(points(period.points.o))")
                                .font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
            } else {
                Text(localized("trends.no_results", locale: locale)).foregroundStyle(.secondary)
            }
        }
        .onAppear { if weeks.isEmpty { weekly = false } }
    }

    @ViewBuilder private func legend(_ periods: [StatsTrend]) -> some View {
        Label("\(viewer) \(wins(periods.reduce(0) { $0 + $1.wins.v }))", systemImage: "square.fill")
            .foregroundStyle(first).font(.caption.weight(.medium))
        Label("\(opponent) \(wins(periods.reduce(0) { $0 + $1.wins.o }))", systemImage: "square.fill")
            .foregroundStyle(second).font(.caption.weight(.medium))
    }

    private func groupedChart(_ periods: [StatsTrend]) -> some View {
        let maximum = periods.map { max($0.wins.v, $0.wins.o) }.max() ?? 1
        let step = max(1, Int(ceil(Double(maximum) / 4)))
        let limit = max(step, Int(ceil(Double(maximum) / Double(step))) * step)
        let every = max(1, Int(ceil(Double(periods.count) / 6)))
        let labels = periods.indices.filter { index in index == periods.count - 1 || (index % every == 0 && periods.count - 1 - index >= every) }.map { Double($0 + 1) }
        return Chart {
            ForEach(Array(periods.enumerated()), id: \.element.id) { index, period in
                let center = Double(index + 1)
                RectangleMark(xStart: .value("Start", center - 0.35), xEnd: .value("End", center - 0.04),
                              yStart: .value("Zero", 0), yEnd: .value("Wins", period.wins.v))
                    .foregroundStyle(first).cornerRadius(3)
                RectangleMark(xStart: .value("Start", center + 0.04), xEnd: .value("End", center + 0.35),
                              yStart: .value("Zero", 0), yEnd: .value("Wins", period.wins.o))
                    .foregroundStyle(second).cornerRadius(3)
            }
        }
        .chartXScale(domain: 0.5...(Double(periods.count) + 0.5))
        .chartYScale(domain: 0...limit)
        .chartXAxis {
            AxisMarks(preset: .aligned, values: labels) { value in
                AxisValueLabel(centered: false, anchor: .top) {
                    if let number = value.as(Double.self), periods.indices.contains(Int(number) - 1) {
                        Text(periods[Int(number) - 1].label(locale: locale)).foregroundStyle(axis)
                    }
                }
            }
        }
        .chartYAxis {
            AxisMarks(position: .leading, values: Array(stride(from: 0, through: limit, by: step))) { value in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [3, 4])).foregroundStyle(grid)
                AxisValueLabel { if let number = value.as(Int.self) { Text(number, format: .number).foregroundStyle(axis) } }
            }
        }
        .chartLegend(.hidden)
        .frame(height: 154)
        .accessibilityLabel(localized("trends.chart_a11y \(viewer) \(opponent)", locale: locale))
    }
}
