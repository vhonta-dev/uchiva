import SwiftUI
import UchivaCore

struct WatchGameView: View {
    let store: WatchStore
    let snapshot: WatchSnapshot
    let interactive: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.isLuminanceReduced) private var dimmed
    @State private var page = 0
    @State private var choosingGesture = false
    @State private var confirmingAbandon = false
    @State private var touchedActionPage = UUID()
    @State private var contacts = Set<SpatialEventCollection.Event.ID>()
    @State private var samples: [WatchTouch] = []
    @State private var start: ContinuousClock.Instant?
    @State private var released = false
    @State private var canceled = false

    private let ink = Color(uchiva: UchivaTokens.Dark.text)
    private let mutedInk = Color(uchiva: UchivaTokens.Dark.mutedText)
    private let wearerRose = Color(uchiva: UchivaTokens.rose)
    private let wearerCranberry = Color(uchiva: UchivaTokens.Dark.action)
    private let opponentCobalt = Color(uchiva: UchivaTokens.Dark.chartSecond)
    private let matchPointGold = Color(uchiva: UchivaTokens.Dark.liveText)
    private let canvasDark = Color(uchiva: 0x05080F)

    private var ordered: [WatchSnapshot.Score] {
        let players = store.score
        if let wearer = players.first(where: { $0.id == store.outbox.account?.playerId }),
           let opponent = players.first(where: { $0.id != wearer.id }) {
            return [wearer, opponent]
        }
        return players
    }

    private var nextServer: String? {
        let scores = store.score
        guard snapshot.competitionOpen, snapshot.result == nil else { return nil }
        return ScoringRules.nextServer(
            first: snapshot.firstServerId, players: scores.map(\.id), scores: scores.map(\.score), target: snapshot.target
        )
    }

    private var serveTurn: ServeTurn? {
        guard snapshot.competitionOpen, snapshot.result == nil else { return nil }
        return ScoringRules.serveTurn(ordered.map(\.score), target: snapshot.target)
    }

    private var isMatchPoint: Bool {
        guard snapshot.competitionOpen, snapshot.result == nil else { return false }
        return ScoringRules.isMatchPoint(ordered.map(\.score), target: snapshot.target)
    }

    private var wearerServes: Bool {
        ordered.first.map { $0.id == nextServer } ?? false
    }

    private var opponentServes: Bool {
        ordered.count > 1 && ordered[1].id == nextServer
    }

    var body: some View {
        TabView(selection: $page) {
            Group {
                if let result = snapshot.result {
                    final(result)
                } else {
                    live
                }
            }
            .tag(0)

            Group {
                if choosingGesture {
                    gestureSelection
                } else if confirmingAbandon {
                    abandonConfirmation
                } else {
                    actions
                }
            }
            .tag(1)
        }
        .tabViewStyle(.verticalPage)
        .foregroundStyle(ink)
        .overlay {
            if page == 0 && store.switchCue && interactive {
                SwitchHandsWave(startedAt: reduceMotion ? nil : store.switchWaveAt)
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
        .onChange(of: interactive) { _, value in
            if !value { resetGesture() }
        }
        .onChange(of: page) { _, next in
            if next == 1 {
                touchedActionPage = UUID()
                resetGesture()
            } else {
                choosingGesture = false
                confirmingAbandon = false
            }
        }
        .task(id: [page, touchedActionPage.hashValue, choosingGesture ? 1 : 0, confirmingAbandon ? 1 : 0]) {
            guard page == 1, !choosingGesture, !confirmingAbandon, snapshot.result == nil, !voiceOver, interactive else { return }
            do {
                try await Task.sleep(for: .seconds(8))
                if !voiceOver, store.snapshot?.result == nil {
                    withAnimation { page = 0 }
                }
            } catch { }
        }
    }

    /// Activity Dual Rings: Apple-native side-by-side circular progress gauges with illuminated
    /// server fill, server-tinted full-bleed background wash, and watchOS 26 Liquid Glass status pill.
    private var live: some View {
        GeometryReader { geometry in
            let ringDiameter = min(max(58, (geometry.size.width - 34) / 2), 78)
            ZStack {
                liveBackground.ignoresSafeArea()

                VStack(spacing: 8) {
                    Spacer(minLength: 4)
                    HStack(alignment: .top, spacing: 10) {
                        if let wearer = ordered.first {
                            playerRing(
                                wearer,
                                isWearer: true,
                                serves: wearerServes,
                                accent: wearerRose,
                                fillTint: Color(uchiva: 0xB52D4F),
                                diameter: ringDiameter
                            )
                        }
                        if ordered.count > 1 {
                            playerRing(
                                ordered[1],
                                isWearer: false,
                                serves: opponentServes,
                                accent: opponentCobalt,
                                fillTint: Color(uchiva: 0x2D5AA3),
                                diameter: ringDiameter
                            )
                        }
                    }
                    .padding(.horizontal, 8)

                    Spacer(minLength: 2)

                    if interactive, let pill = statusPillText {
                        let pillTint: Color = {
                            if isMatchPoint { return matchPointGold }
                            if store.switchCue || wearerServes { return wearerRose }
                            if opponentServes { return opponentCobalt }
                            return Color(uchiva: UchivaTokens.Dark.watchContainerHigh)
                        }()
                        HStack(spacing: 5) {
                            if isMatchPoint || wearerServes || opponentServes {
                                Circle()
                                    .fill(pillTint)
                                    .frame(width: 5, height: 5)
                            }
                            Text(pill)
                                .font(.caption2.weight(.semibold))
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                        .foregroundStyle(ink)
                        .padding(.horizontal, 11)
                        .padding(.vertical, 5)
                        .watchGlassPill(tint: pillTint)
                        .padding(.bottom, 6)
                    } else {
                        Color.clear.frame(height: 24)
                    }
                }
                .padding(.top, 2)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .contentShape(Rectangle())
            .gesture(scoringGesture(width: geometry.size.width))
            .accessibilityElement(children: .combine)
            .accessibilityActions {
                if store.canInput {
                    Button("Point for me") { store.point(wearer: true, beganAt: ContinuousClock().now) }
                    if !snapshot.twoWatch {
                        Button("Point for opponent") { store.point(wearer: false, beganAt: ContinuousClock().now) }
                    }
                }
                if store.canHold { Button("Undo last rally", action: store.hold) }
                Button("Game actions", action: showManagement)
            }
        }
    }

    @ViewBuilder
    private var liveBackground: some View {
        if dimmed {
            Color.black
        } else {
            let washCenter: UnitPoint = wearerServes ? UnitPoint(x: 0.28, y: 0.08)
                : opponentServes ? UnitPoint(x: 0.72, y: 0.08)
                : .top
            let washColor: Color = wearerServes ? Color(uchiva: 0xC42C50).opacity(0.42)
                : opponentServes ? Color(uchiva: 0x4078D6).opacity(0.42)
                : Color(uchiva: UchivaTokens.Dark.surface).opacity(0.5)
            RadialGradient(
                colors: [washColor, Color(uchiva: 0x0B1324), canvasDark],
                center: washCenter,
                startRadius: 4,
                endRadius: 155
            )
        }
    }

    private func playerRing(
        _ player: WatchSnapshot.Score,
        isWearer: Bool,
        serves: Bool,
        accent: Color,
        fillTint: Color,
        diameter: CGFloat
    ) -> some View {
        let target = max(1, snapshot.target)
        let progress = min(1.0, max(0.0, Double(player.score) / Double(target)))
        let ringWidth: CGFloat = dimmed ? 2.5 : 5.5
        return VStack(spacing: 4) {
            ZStack {
                if !dimmed {
                    Circle()
                        .fill(serves ? fillTint.opacity(0.44) : Color.white.opacity(0.03))
                    Circle()
                        .stroke(accent.opacity(serves ? 0.24 : 0.16), lineWidth: ringWidth)
                }
                Circle()
                    .trim(from: 0, to: progress)
                    .stroke(
                        accent.opacity(dimmed ? 0.55 : 1.0),
                        style: StrokeStyle(lineWidth: ringWidth, lineCap: .round)
                    )
                    .rotationEffect(.degrees(-90))
                    .animation(.snappy(duration: 0.25), value: progress)

                Text(player.score, format: .number)
                    .font(UchivaFont.score(player.score >= 100 ? 28 : 38, relativeTo: .largeTitle))
                    .monospacedDigit()
                    .contentTransition(.numericText())
                    .foregroundStyle(serves || isWearer ? ink : mutedInk)
                    .lineLimit(1)
                    .minimumScaleFactor(0.65)
                    .accessibilityLabel("Score \(player.score)")
            }
            .frame(width: diameter, height: diameter)

            Text(player.name)
                .font(UchivaFont.subheading(12, relativeTo: .caption))
                .foregroundStyle(serves ? ink : mutedInk)
                .lineLimit(1)
                .minimumScaleFactor(0.75)

            HStack(spacing: 3) {
                if serves, let turn = serveTurn {
                    let count = min(turn.total, 5)
                    ForEach(0..<count, id: \.self) { index in
                        Circle()
                            .fill(index < turn.remaining ? accent : ink.opacity(0.28))
                            .frame(width: 4.5, height: 4.5)
                    }
                }
            }
            .frame(height: 5)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .combine)
        .accessibilityLabel("\(player.name), \(player.score)\(serves ? ", serves next" : "")")
    }

    private var statusPillText: String? {
        if let feedback = store.feedback { return feedback }
        if store.pendingAction != nil { return "Checking…" }
        if store.switchCue { return "Switch hands" }
        if store.queuedCount > 0 { return "\(store.queuedCount) waiting" }
        if let status = store.status { return status }
        if !snapshot.canScore { return "Opponent scoring" }
        if isMatchPoint { return "Match point" }
        if wearerServes, let name = ordered.first?.name { return "\(name) serves" }
        if opponentServes, ordered.count > 1 { return "\(ordered[1].name) serves" }
        if snapshot.twoWatch { return store.swipeForPoint ? "Swipe left to score" : "Tap to score" }
        return "Tap: you · Swipe: opp"
    }

    private func final(_ result: String) -> some View {
        ZStack {
            Color(uchiva: UchivaTokens.Dark.panel).ignoresSafeArea()
            VStack(spacing: 5) {
                Text(result)
                    .font(UchivaFont.subheading(15, relativeTo: .headline))
                    .multilineTextAlignment(.center)
                    .foregroundStyle(snapshot.confirmedWearerWin ? wearerRose : ink)
                Text(ordered.map { String($0.score) }.joined(separator: " – "))
                    .font(UchivaFont.score(46, relativeTo: .largeTitle)).monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.65)
                Text(ordered.map(\.name).joined(separator: " · "))
                    .font(.caption2)
                    .foregroundStyle(mutedInk)
                    .lineLimit(1)
                let otherGames = store.offers?.activeGames?.filter { $0.game != snapshot.game.reference } ?? []
                if otherGames.count == 1, let activeGame = otherGames.first {
                    Button("Resume game") { store.select(activeGame.game) }
                        .watchGlassButton(prominent: true)
                        .tint(wearerCranberry)
                } else if !otherGames.isEmpty {
                    Button("Games", action: store.leave)
                        .watchGlassButton(prominent: true)
                        .tint(wearerCranberry)
                } else if snapshot.canRematch || store.pendingAction == .rematch {
                    Button(store.pendingAction == .rematch ? "Checking rematch…" : "Rematch") { store.manage(.rematch) }
                        .watchGlassButton(prominent: true)
                        .tint(wearerCranberry)
                        .disabled(store.pendingAction != nil || !interactive)
                } else {
                    Button("Games", action: store.leave)
                        .watchGlassButton(prominent: false)
                }
            }
            .padding(.horizontal, 10)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .overlay {
            if snapshot.confirmedWearerWin, interactive {
                VictorySweep(startedAt: reduceMotion ? nil : store.victoryAt)
                    .ignoresSafeArea()
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
        }
    }

    private var actions: some View {
        List {
            Section("Game actions") {
                if let result = snapshot.result { Text(result).font(.caption).foregroundStyle(mutedInk) }
                if let text = statusPillText { Text(text).font(.caption2).foregroundStyle(mutedInk) }
                if store.queuedCount > 0 || store.pendingAction != nil {
                    Button("Check saved score", action: store.kick)
                }
                if snapshot.competitionOpen {
                    if snapshot.canChangeScoringMode == true || (snapshot.modeVersion ?? 0) > 0 {
                        Text((snapshot.scoringMode ?? .single).title).font(.caption).foregroundStyle(mutedInk)
                    }
                    if snapshot.twoWatch && snapshot.result == nil {
                        Button {
                            choosingGesture = true
                            touchedActionPage = UUID()
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text("Scoring gesture")
                                Text(store.swipeForPoint ? "Swipe left to score" : "Tap to score")
                                    .font(.caption2)
                                    .foregroundStyle(mutedInk)
                            }
                        }
                    }
                    if snapshot.canChangeScoringMode == true {
                        Button(snapshot.twoWatch ? "Switch to one scorer" : "Enable two-watch scoring") { manage(.scoringMode) }
                            .disabled(store.pendingAction != nil)
                    }
                    if store.pendingAction == .scoringMode {
                        Text("Checking scoring mode…").font(.caption2).foregroundStyle(mutedInk)
                    }
                    if snapshot.canTakeOver {
                        Button("Score from this watch") { manage(.takeover) }
                            .disabled(store.pendingAction != nil || store.queuedCount > 0)
                    }
                    if snapshot.twoWatch && store.queuedCount > 0 && store.canHold {
                        Button("Undo waiting point", action: store.hold)
                    } else if let undo = snapshot.undo {
                        Button { manage(.undo) } label: {
                            VStack(alignment: .leading) {
                                Text("Undo")
                                Text(undo.label).font(.caption2).foregroundStyle(mutedInk)
                            }
                        }
                        .disabled(store.pendingAction != nil || store.queuedCount > 0)
                    }
                    if let redo = snapshot.redo {
                        Button { manage(.redo) } label: {
                            VStack(alignment: .leading) {
                                Text("Redo")
                                Text(redo.label).font(.caption2).foregroundStyle(mutedInk)
                            }
                        }
                        .disabled(store.pendingAction != nil || store.queuedCount > 0)
                    }
                }
                if snapshot.canAbandon == true {
                    Button("Abandon game", role: .destructive) {
                        confirmingAbandon = true
                        touchedActionPage = UUID()
                    }
                    .disabled(store.pendingAction != nil || store.queuedCount > 0)
                }
                if snapshot.canFinish {
                    Button("Finish") { manage(.finish) }
                        .disabled(store.pendingAction != nil || store.queuedCount > 0)
                }
            }
            Section {
                Button("Back to score") { withAnimation { page = 0 } }
                Button("Games", action: store.leave)
                Button(action: store.toggleVictoryHaptics) {
                    LabeledContent("Victory haptics", value: store.victoryHaptics ? "On" : "Off")
                }
            }
        }
        .containerBackground(Color(uchiva: UchivaTokens.Dark.panel).gradient, for: .tabView)
    }

    private var gestureSelection: some View {
        List {
            Section("Scoring gesture") {
                gestureChoice("Tap to score", swipe: false)
                gestureChoice("Swipe left to score", swipe: true)
                Button("Back to actions", action: closeSelection)
            }
        }
        .containerBackground(Color(uchiva: UchivaTokens.Dark.panel).gradient, for: .tabView)
    }

    private func gestureChoice(_ label: String, swipe: Bool) -> some View {
        let selected = store.swipeForPoint == swipe
        return Button {
            store.setPointGesture(swipe: swipe)
        } label: {
            HStack {
                Text(label)
                Spacer()
                if selected {
                    Image(systemName: "checkmark")
                        .font(.body.weight(.semibold))
                        .foregroundStyle(wearerRose)
                }
            }
        }
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    private var abandonConfirmation: some View {
        List {
            Section("Abandon game?") {
                Text("The current score will be saved.").font(.caption).foregroundStyle(mutedInk)
                Button("Abandon game", role: .destructive) {
                    store.manage(.abandon)
                    closeSelection()
                }
                .disabled(snapshot.canAbandon != true || store.pendingAction != nil || store.queuedCount > 0)
                Button("Cancel", action: closeSelection)
            }
        }
        .containerBackground(Color(uchiva: UchivaTokens.Dark.panel).gradient, for: .tabView)
    }

    private func closeSelection() {
        choosingGesture = false
        confirmingAbandon = false
        touchedActionPage = UUID()
    }

    private func showManagement() {
        guard interactive else { return }
        withAnimation { page = 1 }
        touchedActionPage = UUID()
        resetGesture()
    }

    private func manage(_ action: WatchCommand.Action) {
        touchedActionPage = UUID()
        store.manage(action)
    }

    private func scoringGesture(width: Double) -> some Gesture {
        SpatialEventGesture()
            .onChanged { events in sample(events) }
            .onEnded { events in
                sample(events)
                defer { resetGesture() }
                guard interactive, !canceled, let start else { return }
                switch WatchGesture.classify(samples, width: width, contacts: contacts.count, released: released) {
                case .wearerPoint: store.scoreGesture(swipe: false, beganAt: start)
                case .opponentPoint: store.scoreGesture(swipe: true, beganAt: start)
                case .hold: store.hold()
                case .management: showManagement()
                case nil: break
                }
            }
    }

    private func sample(_ events: SpatialEventCollection) {
        guard interactive else { resetGesture(); return }
        if start == nil, !events.isEmpty { start = ContinuousClock().now }
        for event in events {
            contacts.insert(event.id)
            if event.phase == .cancelled || event.kind != .touch { canceled = true }
            if event.phase == .ended { released = true }
            guard contacts.count == 1 else { continue }
            if let last = samples.last, last.time == event.timestamp, last.x == event.location.x, last.y == event.location.y {
                continue
            }
            samples.append(WatchTouch(time: event.timestamp, x: event.location.x, y: event.location.y))
        }
    }

    private func resetGesture() {
        contacts.removeAll()
        samples.removeAll()
        start = nil
        released = false
        canceled = false
    }
}
