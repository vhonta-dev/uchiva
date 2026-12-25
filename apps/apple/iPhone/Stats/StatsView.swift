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
    let open: (StatsGame, String) -> Void
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var opponents: [Player]?
    @State private var selected = ""
    @State private var selectedRecord: HeadToHead?
    @State private var page: StatsPage?
    @State private var history: [String?] = [nil]
    @State private var loadedOpponent: String?
    @State private var loading = false
    @State private var problem: String?
    @State private var retry = 0

    var body: some View {
        List {
            if let opponents {
                if opponents.isEmpty {
                    ContentUnavailableView(
                        "No head-to-head stats yet",
                        systemImage: "chart.bar.xaxis",
                        description: Text("Finish a game to see it here.")
                    )
                    .listRowBackground(Color.clear)
                } else {
                    Picker("Opponent", selection: $selected) {
                        ForEach(opponents) { Text($0.displayName).tag($0.id) }
                    }
                    .listRowBackground(UchivaColor.card)
                }
            } else if problem == nil {
                ProgressView("Loading opponents").listRowBackground(UchivaColor.card)
            }

            if loadedOpponent == selected, let record = selectedRecord?.record,
               let name = opponents?.first(where: { $0.id == selected })?.displayName {
                Section("Head-to-head") {
                    let layout = typeSize.isAccessibilitySize
                        ? AnyLayout(VStackLayout(spacing: 8))
                        : AnyLayout(HStackLayout(alignment: .top, spacing: 8))
                    layout {
                        playerRecord("\(viewer.displayName) (you)", wins: record.wins.v, points: record.points.v,
                                     rate: record.pointShare.v, streak: record.longestStreak.v, side: 0)
                        playerRecord(name, wins: record.wins.o, points: record.points.o,
                                     rate: record.pointShare.o, streak: record.longestStreak.o, side: 1)
                    }
                    .listRowInsets(EdgeInsets(top: 8, leading: 8, bottom: 8, trailing: 8))
                    .listRowBackground(UchivaColor.card)
                    if let streak = record.currentStreak {
                        LabeledContent("Current win streak", value: "\(streak.side == "v" ? viewer.displayName : name) · \(streak.length)")
                            .listRowBackground(UchivaColor.card)
                    }
                    if record.games < 5 {
                        Text("Rates need at least five finished games.")
                            .font(.footnote)
                            .foregroundStyle(UchivaColor.mutedText)
                            .listRowBackground(UchivaColor.card)
                    }
                    if let form = selectedRecord?.form, !form.isEmpty {
                        VStack(alignment: .leading, spacing: 8) {
                            Text("Recent form").font(.subheadline.weight(.semibold))
                            LazyVGrid(columns: [GridItem(.adaptive(minimum: 28), spacing: 4)], alignment: .leading, spacing: 4) {
                                ForEach(Array(form.prefix(10).enumerated()), id: \.offset) { _, result in
                                    let won = result.winner == "v"
                                    Text(won ? "W" : "L")
                                        .font(.caption.weight(.bold)).frame(minWidth: 28, minHeight: 28)
                                        .foregroundStyle(won ? UchivaColor.openFg : UchivaColor.abandonedFg)
                                        .background(won ? UchivaColor.openBg : UchivaColor.abandonedBg,
                                                    in: RoundedRectangle(cornerRadius: 8))
                                        .accessibilityLabel(won ? "Win" : "Loss")
                                }
                            }
                            .accessibilityLabel("Recent results, newest first")
                        }
                        .listRowBackground(UchivaColor.card)
                    }
                }
                if let trends = selectedRecord?.trends, !trends.weeks.isEmpty || !trends.months.isEmpty {
                    Section("Trends") {
                        WinTrends(weeks: trends.weeks, months: trends.months, viewer: viewer.displayName, opponent: name)
                            .listRowBackground(UchivaColor.card)
                    }
                }
                if let page {
                    Section("Finished games") {
                        ForEach(page.games) { game in
                            Button { open(game, name) } label: {
                                HStack(spacing: 10) {
                                    let won = game.winner == "v"
                                    Text(won ? "Win" : "Loss").font(.caption.weight(.semibold))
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
                            Button("Newer") { move(to: Array(history.dropLast())) }.disabled(history.count <= 1)
                            Spacer()
                            Button("Older") {
                                if let cursor = page.nextGameCursor { move(to: history + [cursor]) }
                            }
                            .disabled(page.nextGameCursor == nil)
                        }
                        .buttonStyle(.borderless)
                        .disabled(loading)
                        .listRowBackground(UchivaColor.card)
                    }
                }
            } else if loading {
                ProgressView("Loading games").listRowBackground(UchivaColor.card)
            }
            if let problem {
                Text(problem).foregroundStyle(.secondary).listRowBackground(UchivaColor.card)
                Button("Retry") { retry += 1 }.listRowBackground(UchivaColor.card)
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
            Text("\(wins) \(wins == 1 ? "win" : "wins")")
                .font(UchivaFont.score(30, relativeTo: .title)).monospacedDigit()
                .foregroundStyle(side == 0 ? UchivaColor.chartFirst : UchivaColor.chartSecond)
            Text("\(points) points").font(.subheadline).foregroundStyle(UchivaColor.text)
            if let rate {
                Text("\(rate.formatted(.percent.precision(.fractionLength(1)))) point share")
                    .font(.caption)
                    .foregroundStyle(UchivaColor.mutedText)
            } else {
                Text("Not enough games yet").font(.footnote).foregroundStyle(UchivaColor.mutedText)
            }
            Text("Longest streak \(streak)").font(.footnote).foregroundStyle(UchivaColor.mutedText)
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
            if !result.opponents.contains(where: { $0.id == selected }) { selected = result.opponents.first?.id ?? "" }
            problem = nil
        } catch is CancellationError { }
        catch { problem = error.localizedDescription }
    }

    private func loadPair(_ opponent: String) async {
        loading = true
        problem = nil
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
        catch { if selected == opponent { problem = error.localizedDescription } }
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
                problem = nil
            } catch {
                if opponent == selected { problem = error.localizedDescription }
            }
        }
    }
}

struct StatsGameView: View {
    let game: StatsGame
    let viewer: String
    let opponent: String
    let open: () -> Void

    var body: some View {
        List {
            Section("Result") {
                LabeledContent(game.winner == "v" ? "\(viewer) won" : "\(opponent) won", value: "\(game.points.v) – \(game.points.o)")
                    .listRowBackground(UchivaColor.card)
            }
            Section("Rally progression") {
                if !game.progression.isEmpty {
                    ScoreProgressionChart(
                        players: [("v", viewer), ("o", opponent)],
                        rows: game.progression.map { ["v": $0.vScore, "o": $0.oScore] },
                        turningPoint: game.turningPoint
                    )
                    .listRowBackground(UchivaColor.card)
                } else {
                    Text("No rallies recorded.").foregroundStyle(UchivaColor.mutedText)
                        .listRowBackground(UchivaColor.card)
                }
            }
            Section("Game details") {
                LabeledContent("Lead changes", value: "\(game.leadChanges)").listRowBackground(UchivaColor.card)
                LabeledContent("Largest lead", value: "\(viewer) \(game.biggestLead.v) · \(opponent) \(game.biggestLead.o)")
                    .listRowBackground(UchivaColor.card)
                if let rally = game.turningPoint {
                    LabeledContent("Winner stayed ahead from", value: "Rally \(rally)").listRowBackground(UchivaColor.card)
                }
                Button("Open saved scoreboard", action: open).listRowBackground(UchivaColor.card)
            }
            Section("Rally history") {
                ForEach(game.progression, id: \.index) { rally in
                    HStack {
                        VStack(alignment: .leading, spacing: 3) {
                            Text("Rally \(rally.index)")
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
        .navigationTitle("Game progression")
        .navigationBarTitleDisplayMode(.inline)
    }

    private func formattedRallyTime(_ iso: String) -> String {
        let parsed = (try? Date(iso, strategy: .iso8601.time(includingFractionalSeconds: true)))
            ?? (try? Date(iso, strategy: .iso8601))
        guard let parsed else { return iso }
        return parsed.formatted(date: .omitted, time: .standard)
    }
}
