import SwiftUI
import UchivaCore

struct StatsGame: Decodable, Hashable, Identifiable {
    struct Scores: Decodable, Hashable { let v: Int; let o: Int }
    struct Rally: Decodable, Hashable {
        let index: Int
        let vScore: Int
        let oScore: Int
        let at: String
    }

    let id: String
    let competitionId: String
    let createdAt: String
    let winner: String
    let points: Scores
    let biggestLead: Scores
    let leadChanges: Int
    let turningPoint: Int?
    let progression: [Rally]

    var game: GameReference { GameReference(competitionId: competitionId, gameId: id) }
}

private struct StatsPage: Decodable {
    let games: [StatsGame]
    let nextGameCursor: String?
}

private struct HeadToHead: Decodable {
    struct Record: Decodable {
        struct Rates: Decodable { let v: Double?; let o: Double? }
        struct Streak: Decodable { let side: String; let length: Int }

        let games: Int
        let wins: StatsGame.Scores
        let points: StatsGame.Scores
        let longestStreak: StatsGame.Scores
        let pointShare: Rates
        let currentStreak: Streak?
    }

    struct Result: Decodable { let winner: String }
    struct Trends: Decodable { let weeks: [StatsTrend]; let months: [StatsTrend] }
    let trends: Trends?
    let record: Record
    let form: [Result]
    let games: [StatsGame]
    let nextGameCursor: String?
}

struct StatsView: View {
    let session: SessionStore
    let viewer: Player
    var initialOpponent: Player? = nil
    let open: (StatsGame, String) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.locale) private var locale
    @State private var opponents: [Player]?
    @State private var selected: String
    @State private var selectedRecord: HeadToHead?
    @State private var page: StatsPage?
    @State private var history: [String?] = [nil]
    @State private var loadedOpponent: String?
    @State private var loading = false
    @State private var lastError: Error?
    @State private var retry = 0

    init(
        session: SessionStore,
        viewer: Player,
        initialOpponent: Player? = nil,
        open: @escaping (StatsGame, String) -> Void
    ) {
        self.session = session
        self.viewer = viewer
        self.initialOpponent = initialOpponent
        self.open = open
        _selected = State(initialValue: initialOpponent?.id ?? "")
    }

    private var pickerOpponents: [Player] {
        let base = opponents ?? []
        if let initialOpponent, !base.contains(where: { $0.id == initialOpponent.id }) {
            return [initialOpponent] + base
        }
        return base
    }

    var body: some View {
        List {
            if let opponents {
                if pickerOpponents.isEmpty {
                    ContentUnavailableView(
                        localized("stats.empty.title", locale: locale),
                        systemImage: "chart.bar.xaxis",
                        description: Text(localized("stats.empty.description", locale: locale))
                    )
                    .listRowBackground(Color.clear)
                } else {
                    Picker(localized("game_setup.opponent", locale: locale), selection: $selected) {
                        ForEach(pickerOpponents) { Text($0.displayName).tag($0.id) }
                    }
                    .listRowBackground(UchivaColor.card)
                }
            } else if lastError == nil {
                ProgressView(localized("stats.loading_opponents", locale: locale)).listRowBackground(UchivaColor.card)
            }

            if loadedOpponent == selected, let record = selectedRecord?.record,
               let name = pickerOpponents.first(where: { $0.id == selected })?.displayName {
                if record.games == 0 {
                    ContentUnavailableView(
                        localized("stats.no_games_with \(name)", locale: locale),
                        systemImage: "chart.bar.xaxis"
                    )
                    .listRowBackground(Color.clear)
                } else {
                Section(localized("stats.head_to_head", locale: locale)) {
                    let layout = typeSize.isAccessibilitySize
                        ? AnyLayout(VStackLayout(spacing: 8))
                        : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
                    layout {
                        playerRecord(
                            localized("stats.you_name \(viewer.displayName)", locale: locale),
                            wins: record.wins.v,
                            points: record.points.v,
                            rate: record.pointShare.v,
                            streak: record.longestStreak.v,
                            side: 0
                        )
                        playerRecord(
                            name,
                            wins: record.wins.o,
                            points: record.points.o,
                            rate: record.pointShare.o,
                            streak: record.longestStreak.o,
                            side: 1
                        )
                    }
                    .listRowInsets(EdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 8))
                    .listRowBackground(UchivaColor.card)
                    if let streak = record.currentStreak {
                        LabeledContent(
                            localized("stats.current_win_streak", locale: locale),
                            value: "\(streak.side == "v" ? viewer.displayName : name) · \(streak.length)"
                        )
                        .listRowBackground(UchivaColor.card)
                    }
                    if record.games < 5 {
                        Text(localized("stats.rates_min_games", locale: locale))
                            .font(.footnote)
                            .foregroundStyle(UchivaColor.mutedText)
                            .listRowBackground(UchivaColor.card)
                    }
                    if let form = selectedRecord?.form, !form.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text(localized("stats.recent_form", locale: locale)).font(.subheadline.weight(.semibold))
                            LazyVGrid(columns: [GridItem(.adaptive(minimum: 28), spacing: 4)], alignment: .leading, spacing: 4) {
                                ForEach(Array(form.prefix(10).enumerated()), id: \.offset) { _, result in
                                    let won = result.winner == "v"
                                    Text(localized(won ? "stats.win_letter" : "stats.loss_letter", locale: locale))
                                        .font(.caption.weight(.bold)).frame(minWidth: 28, minHeight: 28)
                                        .foregroundStyle(won ? UchivaColor.openFg : UchivaColor.abandonedFg)
                                        .background(won ? UchivaColor.openBg : UchivaColor.abandonedBg,
                                                    in: RoundedRectangle(cornerRadius: 8))
                                        .accessibilityLabel(localized(won ? "stats.win" : "stats.loss", locale: locale))
                                }
                            }
                            .accessibilityLabel(localized("stats.recent_results_a11y", locale: locale))
                        }
                        .listRowBackground(UchivaColor.card)
                    }
                }
                if let trends = selectedRecord?.trends, !trends.weeks.isEmpty || !trends.months.isEmpty {
                    Section(localized("stats.trends", locale: locale)) {
                        WinTrends(weeks: trends.weeks, months: trends.months, viewer: viewer.displayName, opponent: name)
                            .listRowBackground(UchivaColor.card)
                    }
                }
                if let page {
                    Section(localized("stats.finished_games", locale: locale)) {
                        ForEach(page.games) { game in
                            Button { open(game, name) } label: {
                                HStack(spacing: 10) {
                                    let won = game.winner == "v"
                                    Text(localized(won ? "stats.win" : "stats.loss", locale: locale))
                                        .font(.caption.weight(.semibold))
                                        .padding(.horizontal, 8).padding(.vertical, 4)
                                        .foregroundStyle(won ? UchivaColor.openFg : UchivaColor.abandonedFg)
                                        .background(won ? UchivaColor.openBg : UchivaColor.abandonedBg, in: Capsule())
                                    Text("\(game.points.v) – \(game.points.o)")
                                        .font(UchivaFont.score(24, relativeTo: .headline)).monospacedDigit()
                                        .foregroundStyle(UchivaColor.text)
                                    Spacer()
                                    Image(systemName: "chevron.right").font(.caption)
                                        .foregroundStyle(UchivaColor.mutedText).accessibilityHidden(true)
                                }
                            }
                            .listRowBackground(UchivaColor.card)
                        }
                        HStack {
                            Button(localized("stats.newer", locale: locale)) { move(to: Array(history.dropLast())) }
                                .disabled(history.count <= 1)
                            Spacer()
                            Button(localized("stats.older", locale: locale)) {
                                if let cursor = page.nextGameCursor { move(to: history + [cursor]) }
                            }
                            .disabled(page.nextGameCursor == nil)
                        }
                        .buttonStyle(.borderless)
                        .disabled(loading)
                        .listRowBackground(UchivaColor.card)
                    }
                }
                }
            } else if loading {
                ProgressView(localized("stats.loading_games", locale: locale)).listRowBackground(UchivaColor.card)
            }
            if let lastError {
                Text(localizedErrorText(lastError, locale: locale))
                    .foregroundStyle(.secondary)
                    .listRowBackground(UchivaColor.card)
                Button(localized("common.retry", locale: locale)) { retry += 1 }
                    .listRowBackground(UchivaColor.card)
            }
        }
        .scrollContentBackground(.hidden)
        .background(UchivaColor.panel)
        .task(id: retry) {
            if opponents == nil { await loadOpponents() }
            else if !selected.isEmpty { await loadPair(selected) }
        }
        .task(id: selected) {
            guard !selected.isEmpty, loadedOpponent != selected else { return }
            await loadPair(selected)
        }
        .refreshable {
            await loadOpponents()
            if !selected.isEmpty { await loadPair(selected) }
        }
    }

    private func playerRecord(_ name: String, wins: Int, points: Int, rate: Double?, streak: Int, side: Int) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(name)
                .font(UchivaFont.subheading(15, relativeTo: .headline))
                .foregroundStyle(UchivaColor.text)
            Text(localized("comp.detail.wins \(wins)", locale: locale))
                .font(UchivaFont.score(30, relativeTo: .title)).monospacedDigit()
                .foregroundStyle(side == 0 ? UchivaColor.chartFirst : UchivaColor.chartSecond)
            Text(localized("stats.points_count \(points)", locale: locale))
                .font(.subheadline)
                .foregroundStyle(UchivaColor.text)
            if let rate {
                let formattedRate = rate.formatted(FloatingPointFormatStyle<Double>.Percent().precision(.fractionLength(1)).locale(locale))
                Text(localized("stats.point_share \(formattedRate)", locale: locale))
                    .font(.caption)
                    .foregroundStyle(UchivaColor.mutedText)
            } else {
                Text(localized("stats.not_enough_games", locale: locale))
                    .font(.footnote)
                    .foregroundStyle(UchivaColor.mutedText)
            }
            Text(localized("stats.longest_streak \(streak)", locale: locale))
                .font(.footnote)
                .foregroundStyle(UchivaColor.mutedText)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(UchivaColor.playerTint(side), in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 14, style: .continuous)
                .stroke(UchivaColor.border, lineWidth: 1)
        )
    }

    private func loadOpponents() async {
        struct Result: Decodable { let opponents: [Player] }
        do {
            let result: Result = try await session.authorized { try await session.api.get("/api/stats/opponents", token: $0) }
            opponents = result.opponents
            if selected.isEmpty {
                selected = initialOpponent?.id ?? result.opponents.first?.id ?? ""
            } else if selected != initialOpponent?.id && !result.opponents.contains(where: { $0.id == selected }) {
                selected = result.opponents.first?.id ?? ""
            }
            lastError = nil
        } catch is CancellationError { }
        catch { lastError = error }
    }

    private func loadPair(_ opponent: String) async {
        loading = true
        lastError = nil
        defer { if selected == opponent { loading = false } }
        do {
            let record: HeadToHead = try await session.authorized {
                try await session.api.get("/api/stats/head-to-head", token: $0, query: [
                    .init(name: "opponentId", value: opponent),
                    .init(name: "timeZone", value: TimeZone.current.identifier),
                ])
            }
            guard selected == opponent, !Task.isCancelled else { return }
            selectedRecord = record
            page = StatsPage(games: record.games, nextGameCursor: record.nextGameCursor)
            loadedOpponent = opponent
            history = [nil]
        } catch is CancellationError { }
        catch { if selected == opponent { lastError = error } }
    }

    private func move(to stack: [String?]) {
        guard let entry = stack.last else { return }
        let opponent = selected
        loading = true
        Task {
            defer { if selected == opponent { loading = false } }
            do {
                let older: StatsPage
                if let cursor = entry {
                    older = try await session.authorized {
                        try await session.api.get("/api/stats/head-to-head/games", token: $0, query: [
                            .init(name: "opponentId", value: opponent), .init(name: "before", value: cursor),
                        ])
                    }
                } else if let record = selectedRecord {
                    older = StatsPage(games: record.games, nextGameCursor: record.nextGameCursor)
                } else {
                    return
                }
                guard opponent == selected else { return }
                page = older
                history = stack
                lastError = nil
            } catch {
                if opponent == selected { lastError = error }
            }
        }
    }
}

struct StatsGameView: View {
    let game: StatsGame
    let viewer: String
    let opponent: String
    let open: () -> Void
    @Environment(\.locale) private var locale

    var body: some View {
        List {
            Section(localized("stats.result", locale: locale)) {
                LabeledContent(
                    localized("stats.player_won \(game.winner == "v" ? viewer : opponent)", locale: locale),
                    value: "\(game.points.v) – \(game.points.o)"
                )
                .listRowBackground(UchivaColor.card)
            }
            Section(localized("stats.rally_progression", locale: locale)) {
                if !game.progression.isEmpty {
                    ScoreProgressionChart(
                        players: [("v", viewer), ("o", opponent)],
                        rows: game.progression.map { ["v": $0.vScore, "o": $0.oScore] },
                        turningPoint: game.turningPoint
                    )
                    .listRowBackground(UchivaColor.card)
                } else {
                    Text(localized("stats.no_rallies_recorded", locale: locale))
                        .foregroundStyle(UchivaColor.mutedText)
                        .listRowBackground(UchivaColor.card)
                }
            }
            Section(localized("stats.game_details", locale: locale)) {
                LabeledContent(localized("stats.lead_changes", locale: locale), value: "\(game.leadChanges)")
                    .listRowBackground(UchivaColor.card)
                LabeledContent(
                    localized("stats.largest_lead", locale: locale),
                    value: "\(viewer) \(game.biggestLead.v) · \(opponent) \(game.biggestLead.o)"
                )
                .listRowBackground(UchivaColor.card)
                if let rally = game.turningPoint {
                    LabeledContent(
                        localized("stats.winner_stayed_ahead", locale: locale),
                        value: localized("stats.rally_number \(rally)", locale: locale)
                    )
                    .listRowBackground(UchivaColor.card)
                }
                Button(localized("stats.open_saved_scoreboard", locale: locale), action: open)
                    .listRowBackground(UchivaColor.card)
            }
            Section(localized("game.rally_history", locale: locale)) {
                ForEach(game.progression, id: \.index) { rally in
                    HStack {
                        VStack(alignment: .leading, spacing: 3) {
                            Text(localized("stats.rally_number \(rally.index)", locale: locale))
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(UchivaColor.text)
                            Text(formattedRallyTime(rally.at))
                                .font(.footnote)
                                .foregroundStyle(UchivaColor.mutedText)
                        }
                        Spacer()
                        Text("\(rally.vScore) – \(rally.oScore)")
                            .font(UchivaFont.score(22, relativeTo: .headline)).monospacedDigit()
                            .foregroundStyle(UchivaColor.text)
                    }
                    .listRowBackground(UchivaColor.card)
                }
            }
        }
        .scrollContentBackground(.hidden)
        .background(UchivaColor.panel)
        .navigationTitle(localized("stats.game_progression_title", locale: locale))
        .navigationBarTitleDisplayMode(.inline)
    }

    private func formattedRallyTime(_ iso: String) -> String {
        let parsed = (try? Date(iso, strategy: .iso8601.time(includingFractionalSeconds: true)))
            ?? (try? Date(iso, strategy: .iso8601))
        guard let parsed else { return iso }
        return parsed.formatted(Date.FormatStyle(date: .omitted, time: .standard).locale(locale))
    }
}
