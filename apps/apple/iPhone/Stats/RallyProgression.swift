import Charts
import SwiftUI
import UchivaCore

private struct RallyValue {
    let first: Int
    let second: Int
    var margin: Int { first - second }
}

private struct RallyMoment: Identifiable {
    let rally: Int
    let label: String
    var id: Int { rally }
}

private struct RallyAnalysis {
    let decisive: Int?
    let moments: [RallyMoment]

    init(
        scores: [RallyValue],
        firstName: String,
        secondName: String,
        finished: Bool,
        turningPoint: Int?,
        locale: Locale
    ) {
        let margins = scores.map(\.margin)
        let finalMargin = margins.last ?? 0
        let winner = finalMargin > 0 ? firstName : secondName
        let sign = finalMargin.signum()
        let calculated = (margins.lastIndex { $0.signum() != sign } ?? -1) + 2
        decisive = finished && sign != 0 ? turningPoint ?? calculated : nil
        let firstLead = max(0, margins.max() ?? 0)
        let secondLead = min(0, margins.min() ?? 0)
        var entries: [Int: String] = [:]
        if firstLead > 0, let index = margins.firstIndex(of: firstLead) {
            entries[index + 1] = localized("rally.biggest_lead \(firstName)", locale: locale)
        }
        if secondLead < 0, let index = margins.firstIndex(of: secondLead) {
            entries[index + 1] = localized("rally.biggest_lead \(secondName)", locale: locale)
        }
        let deficit = sign > 0 ? secondLead : firstLead
        if finished, sign != 0, deficit != 0, let start = margins.firstIndex(of: deficit),
           let recovery = margins.indices.first(where: { $0 > start && margins[$0] == 0 }) {
            entries[recovery + 1] = localized("rally.level_again", locale: locale)
        }
        if let tie = margins.lastIndex(of: 0) {
            entries[tie + 1] = localized(finished ? "rally.last_tie" : "rally.latest_tie", locale: locale)
        }
        if let decisive, scores.indices.contains(decisive - 1) {
            entries[decisive] = localized("rally.took_final_lead \(winner)", locale: locale)
        }
        entries[scores.count] = finished
            ? (sign == 0 ? localized("rally.final_score", locale: locale) : localized("stats.player_won \(winner)", locale: locale))
            : localized("rally.latest_rally", locale: locale)
        moments = entries.keys.sorted().compactMap { rally in entries[rally].map { RallyMoment(rally: rally, label: $0) } }
    }
}

struct ScoreProgressionChart: View {
    let players: [(id: String, name: String)]
    let rows: [[String: Int]]
    var finished = true
    var turningPoint: Int? = nil
    @Environment(\.locale) private var locale
    @State private var selection: Int?

    private let firstInk = UchivaColor.chartFirst
    private let secondInk = UchivaColor.chartSecond
    private let axis = UchivaColor.chartAxis
    private let grid = UchivaColor.chartGrid
    private let tie = UchivaColor.chartTie
    private let highlight = UchivaColor.chartSelection

    var body: some View {
        if players.count == 2, !rows.isEmpty {
            let firstName = players[0].name, secondName = players[1].name
            let scores = rows.map { RallyValue(first: $0[players[0].id] ?? 0, second: $0[players[1].id] ?? 0) }
            let analysis = RallyAnalysis(
                scores: scores,
                firstName: firstName,
                secondName: secondName,
                finished: finished,
                turningPoint: turningPoint,
                locale: locale
            )
            let rally = min(scores.count, max(1, selection ?? analysis.decisive ?? scores.count))
            VStack(alignment: .leading, spacing: 10) {
                inspectedScore(scores, rally: rally, firstName: firstName, secondName: secondName, decisive: analysis.decisive)
                Text(localized("rally.ahead \(firstName)", locale: locale))
                    .font(.caption.weight(.semibold))
                    .foregroundStyle(firstInk)
                leadChart(scores, rally: rally, firstName: firstName, secondName: secondName)
                HStack(alignment: .firstTextBaseline) {
                    Text(localized("rally.ahead \(secondName)", locale: locale))
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(secondInk)
                    Spacer(minLength: 8)
                    Text(localized("rally.dots_mark_ties", locale: locale)).font(.caption).foregroundStyle(axis)
                }
                if scores.count > 1 {
                    HStack {
                        Text(localized("rally.inspect", locale: locale)).font(.subheadline.weight(.semibold))
                        Spacer()
                        Text("\(rally) / \(scores.count)").font(.subheadline.monospacedDigit()).foregroundStyle(axis)
                    }
                    Slider(value: Binding(get: { Double(rally) }, set: { selection = Int($0.rounded()) }), in: 1...Double(scores.count), step: 1)
                        .tint(firstInk)
                        .accessibilityLabel(localized("rally.inspect", locale: locale))
                        .accessibilityValue(
                            localized(
                                "rally.inspect_a11y \(rally) \(firstName) \(scores[rally - 1].first) \(secondName) \(scores[rally - 1].second)",
                                locale: locale
                            )
                        )
                }
                Text(localized("rally.key_moments", locale: locale))
                    .font(.subheadline.weight(.semibold))
                    .accessibilityAddTraits(.isHeader)
                ForEach(analysis.moments) { moment in
                    let score = scores[moment.rally - 1]
                    Button { selection = moment.rally } label: {
                        HStack(spacing: 8) {
                            VStack(alignment: .leading, spacing: 3) {
                                Text(localized("stats.rally_number \(moment.rally)", locale: locale))
                                    .font(.caption)
                                    .foregroundStyle(axis)
                                Text(moment.label)
                                    .font(.subheadline.weight(moment.rally == rally ? .semibold : .regular))
                                    .foregroundStyle(UchivaColor.text)
                            }
                            Spacer(minLength: 4)
                            scoreChip(score.first, name: firstName, color: firstInk, side: 0)
                            scoreChip(score.second, name: secondName, color: secondInk, side: 1)
                        }
                        .padding(8)
                        .frame(minHeight: 44)
                        .background(moment.rally == rally ? highlight : Color.clear, in: RoundedRectangle(cornerRadius: 8))
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(moment.rally == rally ? .isSelected : [])
                }
            }
        }
    }

    private func inspectedScore(_ scores: [RallyValue], rally: Int, firstName: String, secondName: String, decisive: Int?) -> some View {
        let score = scores[rally - 1]
        let previous = rally > 1 ? scores[rally - 2] : RallyValue(first: 0, second: 0)
        let scorer = score.first > previous.first ? firstName : secondName
        let event: String = {
            if rally == decisive { return localized("rally.final_lead_established", locale: locale) }
            if finished && rally == scores.count { return localized("rally.game_ended", locale: locale) }
            if score.margin == 0 { return localized("rally.tied", locale: locale) }
            let leader = score.margin > 0 ? firstName : secondName
            return localized("rally.ahead_by \(leader) \(abs(score.margin))", locale: locale)
        }()
        return VStack(alignment: .leading, spacing: 5) {
            Text(localized("rally.of_total \(rally) \(scores.count)", locale: locale))
                .font(.caption.weight(.medium))
                .foregroundStyle(axis)
            HStack(alignment: .firstTextBaseline, spacing: 8) {
                Text("\(firstName) \(score.first)").foregroundStyle(firstInk)
                Text("–").foregroundStyle(axis)
                Text("\(score.second) \(secondName)").foregroundStyle(secondInk)
            }
            .font(.title3.weight(.semibold).monospacedDigit())
            Text(localized("rally.scored_event \(scorer) \(event)", locale: locale))
                .font(.footnote)
                .foregroundStyle(axis)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(UchivaColor.secondary, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
    }

    private func scoreChip(_ score: Int, name: String, color: Color, side: Int) -> some View {
        Text(score, format: .number).font(.subheadline.weight(.semibold).monospacedDigit())
            .foregroundStyle(color).padding(.horizontal, 8).padding(.vertical, 5)
            .background(UchivaColor.playerTint(side), in: RoundedRectangle(cornerRadius: 6))
            .accessibilityLabel("\(name) \(score)")
    }

    private func leadChart(_ scores: [RallyValue], rally: Int, firstName: String, secondName: String) -> some View {
        let maximum = scores.map { abs($0.margin) }.max() ?? 1
        let step = max(1, Int(ceil(Double(maximum) / 4)))
        let limit = max(step, Int(ceil(Double(maximum) / Double(step))) * step)
        let ticks = Array(Set([1, scores.count] + Array(stride(from: 5, to: max(5, scores.count - 1), by: 5)))).sorted().map(Double.init)
        return Chart {
            RectangleMark(xStart: .value("Selection start", Double(rally) - 0.5), xEnd: .value("Selection end", Double(rally) + 0.5),
                          yStart: .value("Minimum margin", -limit), yEnd: .value("Maximum margin", limit))
                .foregroundStyle(highlight)
            RuleMark(y: .value("Tie", 0)).foregroundStyle(tie)
            ForEach(Array(scores.enumerated()), id: \.offset) { index, score in
                if score.margin == 0 {
                    PointMark(x: .value("Rally", Double(index + 1)), y: .value("Margin", 0))
                        .symbolSize(16).foregroundStyle(tie)
                } else {
                    RectangleMark(
                        xStart: .value("Rally start", Double(index + 1) - 0.34),
                        xEnd: .value("Rally end", Double(index + 1) + 0.34),
                        yStart: .value("Lower margin", min(0, score.margin)),
                        yEnd: .value("Upper margin", max(0, score.margin))
                    )
                        .foregroundStyle(score.margin > 0 ? firstInk : secondInk)
                        .cornerRadius(2)
                }
            }
            PointMark(x: .value("Selected rally", Double(rally)), y: .value("Margin", scores[rally - 1].margin))
                .foregroundStyle(scores[rally - 1].margin > 0 ? firstInk : scores[rally - 1].margin < 0 ? secondInk : tie)
                .symbolSize(40)
        }
        .chartXScale(domain: 0.5...(Double(scores.count) + 0.5))
        .chartYScale(domain: -limit...limit)
        .chartXAxis {
            AxisMarks(preset: .aligned, values: ticks) { value in
                AxisValueLabel(centered: false, anchor: .top) { if let number = value.as(Double.self) { Text(Int(number), format: .number).foregroundStyle(axis) } }
            }
        }
        .chartYAxis {
            AxisMarks(position: .leading, values: Array(stride(from: -limit, through: limit, by: step))) { value in
                AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: [3, 4])).foregroundStyle(grid)
                AxisValueLabel { if let number = value.as(Int.self) { Text(number > 0 ? "+\(number)" : "\(number)").foregroundStyle(axis) } }
            }
        }
        .chartLegend(.hidden)
        .frame(height: 182)
        .accessibilityLabel(localized("rally.chart_a11y \(firstName) \(secondName)", locale: locale))
    }
}
