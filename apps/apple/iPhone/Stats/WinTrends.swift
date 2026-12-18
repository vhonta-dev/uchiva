import Charts
import SwiftUI
import UchivaCore

struct StatsTrend: Decodable, Identifiable {
    let period: String
    let games: Int
    let wins: StatsGame.Scores
    let points: StatsGame.Scores
    var id: String { period }

    var label: String {
        let parts = period.split(separator: "-")
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        if parts.count == 2, parts[1].hasPrefix("W"), let year = Int(parts[0]), let week = Int(parts[1].dropFirst()) {
            var calendar = Calendar(identifier: .iso8601)
            calendar.timeZone = TimeZone(secondsFromGMT: 0) ?? .gmt
            if let date = calendar.date(from: DateComponents(weekday: 2, weekOfYear: week, yearForWeekOfYear: year)) {
                formatter.dateFormat = "MMM d"
                return formatter.string(from: date)
            }
        } else {
            formatter.dateFormat = "yyyy-MM"
            if let date = formatter.date(from: period) {
                formatter.dateFormat = "MMM yy"
                return formatter.string(from: date)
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
    @State private var weekly = true
    private let first = Color(uchiva: UchivaTokens.chartFirst)
    private let second = Color(uchiva: UchivaTokens.chartSecond)
    private let axis = Color(uchiva: UchivaTokens.chartAxis)
    private let grid = Color(uchiva: UchivaTokens.chartGrid)

    private func wins(_ count: Int) -> String { "\(count) \(count == 1 ? "win" : "wins")" }

    var body: some View {
        let periods = weekly ? weeks : months
        let plotted = Array(periods.suffix(12))
        VStack(alignment: .leading, spacing: 10) {
            Picker("Trend period", selection: $weekly) {
                Text("By week").tag(true)
                Text("By month").tag(false)
            }
            .pickerStyle(.segmented)
            if let latest = plotted.last {
                Text("\(plotted.reduce(0) { $0 + $1.games }) games · \(plotted.count) \(plotted.count == 1 ? "period" : "periods") shown")
                    .font(.caption).foregroundStyle(axis)
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 12) { legend(plotted) }
                    VStack(alignment: .leading, spacing: 4) { legend(plotted) }
                }
                groupedChart(plotted)
                Text("\(latest.label) · \(viewer) \(wins(latest.wins.v)) · \(opponent) \(wins(latest.wins.o))")
                    .font(.footnote).foregroundStyle(axis)
                DisclosureGroup("Trend values") {
                    ForEach(Array(periods.reversed())) { period in
                        VStack(alignment: .leading, spacing: 4) {
                            Text("\(period.period) · \(period.games) games").font(.subheadline.weight(.semibold))
                            Text("\(viewer) \(wins(period.wins.v)), \(period.points.v) points · \(opponent) \(wins(period.wins.o)), \(period.points.o) points")
                                .font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
            } else {
                Text("No results for this period.").foregroundStyle(.secondary)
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
                AxisValueLabel(centered: false, anchor: .top) { if let number = value.as(Double.self), periods.indices.contains(Int(number) - 1) { Text(periods[Int(number) - 1].label).foregroundStyle(axis) } }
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
        .accessibilityLabel("Wins by period, \(viewer) first bar and \(opponent) second bar. Trend values list exact results.")
    }
}
