import SwiftUI
import UchivaCore

struct WatchGameView: View {
    let store: WatchStore
    let localeStore: LocaleStore
    let snapshot: WatchSnapshot
    let interactive: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.accessibilityVoiceOverEnabled) private var voiceOver
    @Environment(\.isLuminanceReduced) private var dimmed
    @Environment(\.locale) private var locale
    @State private var page = 0
    @State private var choosingGesture = false
    @State private var choosingLanguage = false
    @State private var confirmingAbandon = false
    @State private var touchedActionPage = UUID()
    @State private var victoryStamped = false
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
    private let canvasDark = Color(uchiva: 0x060A14)
    private let idleCardSurface = Color(uchiva: 0x142038)

    private var ordered: [WatchSnapshot.Score] {
        store.displayedPlayers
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
                if let result = snapshot.watchResultText(locale: locale) {
                    final(result)
                } else {
                    live
                }
            }
            .tag(0)

            Group {
                if choosingGesture {
                    gestureSelection
                } else if choosingLanguage {
                    WatchLanguageSelectionList(
                        localeStore: localeStore,
                        backTitle: watchLocalized("common.back_to_actions", locale: locale),
                        onClose: closeSelection
                    )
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
                SwitchHandsOverlay(startedAt: reduceMotion ? nil : store.switchWaveAt)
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
                choosingLanguage = false
                confirmingAbandon = false
            }
        }
        .task(id: [page, touchedActionPage.hashValue, choosingGesture ? 1 : 0, choosingLanguage ? 1 : 0, confirmingAbandon ? 1 : 0]) {
            guard page == 1, !choosingGesture, !choosingLanguage, !confirmingAbandon, snapshot.result == nil, !voiceOver, interactive else { return }
            do {
                try await Task.sleep(for: .seconds(8))
                if !voiceOver, store.snapshot?.result == nil {
                    withAnimation { page = 0 }
                }
            } catch { }
        }
    }

    /// Option A — Stacked Full-Width Score Cards:
    /// Embraces the tall rectangular Apple Watch display for massive mid-rally scores (54–60pt),
    /// unmistakable full-card server highlight, clean top clock clearance, and zero scroll-dot crowding.
    private var live: some View {
        GeometryReader { geometry in
            let compact = geometry.size.height < 200
            let scoreFontSize: CGFloat = compact ? 50 : 58
            ZStack {
                liveBackground.ignoresSafeArea()

                VStack(spacing: compact ? 6 : 7) {
                    if let wearer = ordered.first {
                        playerCard(
                            wearer,
                            isWearer: true,
                            serves: wearerServes,
                            accent: wearerRose,
                            servingGradient: [Color(uchiva: 0x8F2140), Color(uchiva: 0x5E162C)],
                            scoreFontSize: scoreFontSize,
                            compact: compact
                        )
                    }
                    if ordered.count > 1 {
                        playerCard(
                            ordered[1],
                            isWearer: false,
                            serves: opponentServes,
                            accent: opponentCobalt,
                            servingGradient: [Color(uchiva: 0x204B8E), Color(uchiva: 0x153161)],
                            scoreFontSize: scoreFontSize,
                            compact: compact
                        )
                    }

                    if interactive, let pill = statusPillText {
                        let pillTint: Color = {
                            if isMatchPoint { return matchPointGold }
                            if store.switchCue || wearerServes { return wearerRose }
                            if opponentServes { return opponentCobalt }
                            return Color(uchiva: UchivaTokens.Dark.watchContainerHigh)
                        }()
                        HStack(spacing: 5) {
                            if store.switchCue {
                                Image(systemName: "arrow.left.arrow.right")
                                    .font(.system(size: 10, weight: .bold))
                                    .foregroundStyle(wearerRose)
                            } else if isMatchPoint || wearerServes || opponentServes {
                                Circle()
                                    .fill(pillTint)
                                    .frame(width: 6, height: 6)
                            }
                            Text(pill)
                                .font(UchivaFont.subheading(12, relativeTo: .caption))
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                        .foregroundStyle(ink)
                        .padding(.horizontal, 12)
                        .padding(.vertical, 5)
                        .watchGlassPill(tint: pillTint)
                    } else {
                        Color.clear.frame(height: compact ? 18 : 22)
                    }
                }
                .padding(.top, compact ? 2 : 4)
                .padding(.leading, 8)
                .padding(.trailing, 11) // Clear of verticalPage scroll dots on the trailing edge
                .padding(.bottom, compact ? 4 : 6)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .contentShape(Rectangle())
            .gesture(scoringGesture(width: geometry.size.width, height: geometry.size.height))
            .accessibilityElement(children: .combine)
            .accessibilityActions {
                if store.canInput {
                    if snapshot.isOperator {
                        if let first = ordered.first {
                            Button(watchLocalized("watch.point_for \(first.name)", locale: locale)) {
                                store.operatorPoint(top: true, beganAt: ContinuousClock().now)
                            }
                        }
                        if ordered.count > 1 {
                            Button(watchLocalized("watch.point_for \(ordered[1].name)", locale: locale)) {
                                store.operatorPoint(top: false, beganAt: ContinuousClock().now)
                            }
                        }
                    } else {
                        Button(watchLocalized("watch.point_for_me", locale: locale)) {
                            store.point(wearer: true, beganAt: ContinuousClock().now)
                        }
                        if !snapshot.twoWatch {
                            Button(watchLocalized("watch.point_for_opponent", locale: locale)) {
                                store.point(wearer: false, beganAt: ContinuousClock().now)
                            }
                        }
                    }
                }
                if store.canHold {
                    Button(watchLocalized("watch.undo_last_rally", locale: locale), action: store.hold)
                }
                Button(watchLocalized("watch.game_actions", locale: locale), action: showManagement)
            }
        }
    }

    @ViewBuilder
    private var liveBackground: some View {
        if dimmed {
            Color.black
        } else {
            let washColor: Color = wearerServes ? Color(uchiva: 0xC42C50).opacity(0.30)
                : opponentServes ? Color(uchiva: 0x3B72CF).opacity(0.30)
                : Color(uchiva: UchivaTokens.Dark.surface).opacity(0.35)
            RadialGradient(
                colors: [washColor, Color(uchiva: 0x0A1222), canvasDark],
                center: .top,
                startRadius: 6,
                endRadius: 165
            )
        }
    }

    private func playerCard(
        _ player: WatchSnapshot.Score,
        isWearer: Bool,
        serves: Bool,
        accent: Color,
        servingGradient: [Color],
        scoreFontSize: CGFloat,
        compact: Bool
    ) -> some View {
        let target = max(1, snapshot.target)
        let progress = min(1.0, max(0.0, Double(player.score) / Double(target)))
        let shape = RoundedRectangle(cornerRadius: compact ? 16 : 20, style: .continuous)
        let resolvedScoreSize: CGFloat = player.score >= 100 ? scoreFontSize * 0.72 : scoreFontSize

        return ZStack(alignment: .bottomLeading) {
            if dimmed {
                shape
                    .fill(Color.black)
                    .overlay(
                        shape.stroke(
                            serves ? accent.opacity(0.75) : ink.opacity(0.18),
                            lineWidth: serves ? 1.75 : 1
                        )
                    )
            } else {
                Group {
                    if serves {
                        LinearGradient(
                            colors: servingGradient,
                            startPoint: .topLeading,
                            endPoint: .bottomTrailing
                        )
                    } else {
                        idleCardSurface.opacity(0.92)
                    }
                }
                .clipShape(shape)
                .overlay(
                    shape.stroke(
                        serves ? accent.opacity(0.65) : ink.opacity(0.10),
                        lineWidth: serves ? 1.5 : 1
                    )
                )
            }

            HStack(alignment: .center, spacing: 6) {
                VStack(alignment: .leading, spacing: 4) {
                    Text(player.name)
                        .font(UchivaFont.heading(compact ? 15 : 16, relativeTo: .headline))
                        .foregroundStyle(serves || isWearer ? ink : mutedInk)
                        .lineLimit(1)
                        .minimumScaleFactor(0.75)

                    if serves, let turn = serveTurn {
                        HStack(spacing: 4) {
                            let count = min(turn.total, 5)
                            ForEach(0..<count, id: \.self) { index in
                                Circle()
                                    .fill(index < turn.remaining ? ink : ink.opacity(0.30))
                                    .frame(width: 6, height: 6)
                            }
                            Text(watchLocalized("watch.serves", locale: locale))
                                .font(.system(size: 9.5, weight: .bold))
                                .tracking(0.4)
                                .foregroundStyle(ink.opacity(0.88))
                                .lineLimit(1)
                                .minimumScaleFactor(0.8)
                        }
                    } else if player.isGuest == true {
                        Text(watchLocalized("watch.guest_to \(target)", locale: locale))
                            .font(.system(size: 10.5, weight: .semibold))
                            .foregroundStyle(mutedInk.opacity(0.72))
                    } else {
                        Text(watchLocalized("watch.to_short \(target)", locale: locale))
                            .font(.system(size: 10.5, weight: .semibold))
                            .foregroundStyle(mutedInk.opacity(0.72))
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)

                Text(player.score, format: .number)
                    .font(UchivaFont.score(resolvedScoreSize, relativeTo: .largeTitle))
                    .monospacedDigit()
                    .contentTransition(.numericText())
                    .foregroundStyle(serves || isWearer ? ink : ink.opacity(0.80))
                    .lineLimit(1)
                    .minimumScaleFactor(0.65)
                    .accessibilityLabel(watchLocalized("watch.score_a11y \(player.score)", locale: locale))
            }
            .padding(.horizontal, compact ? 11 : 13)
            .padding(.vertical, compact ? 6 : 8)

            // Subtle progress bar cleanly inset inside the card's rounded bottom edge
            if !dimmed {
                GeometryReader { bar in
                    ZStack(alignment: .leading) {
                        Capsule().fill(Color.white.opacity(0.10))
                        Capsule()
                            .fill(accent)
                            .frame(width: max(progress > 0 ? 6 : 0, bar.size.width * progress))
                            .animation(.snappy(duration: 0.25), value: progress)
                    }
                }
                .frame(height: 3.5)
                .padding(.horizontal, compact ? 11 : 13)
                .padding(.bottom, 5)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .clipShape(shape)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(
            serves
                ? watchLocalized("watch.player_card_serving_a11y \(player.name) \(player.score)", locale: locale)
                : watchLocalized("watch.player_card_a11y \(player.name) \(player.score)", locale: locale)
        )
    }

    private var statusPillText: String? {
        if let feedback = store.feedbackText(locale: locale) { return feedback }
        if store.reconcilingOnWake { return watchLocalized("watch.syncing", locale: locale) }
        if store.pendingAction != nil { return watchLocalized("watch.checking", locale: locale) }
        if store.switchCue { return watchLocalized("watch.switch_hands", locale: locale) }
        if store.queuedCount > 0 { return watchLocalized("watch.waiting_count \(store.queuedCount)", locale: locale) }
        if let status = store.statusText(locale: locale) { return status }
        if !snapshot.canScore {
            if snapshot.isCourtside { return watchLocalized("watch.scored_courtside", locale: locale) }
            let scorerName = snapshot.organizerName.flatMap { $0.isEmpty ? nil : $0 }
                ?? watchLocalized("watch.opponent_fallback", locale: locale)
            return watchLocalized("watch.opponent_scoring \(scorerName)", locale: locale)
        }
        if isMatchPoint { return watchLocalized("watch.match_point", locale: locale) }
        if snapshot.isOperator { return watchLocalized("watch.op_tap_player", locale: locale) }
        if snapshot.twoWatch {
            return watchLocalized(store.swipeForPoint ? "watch.swipe_left_to_score" : "watch.tap_to_score", locale: locale)
        }
        return watchLocalized("watch.tap_you_swipe_opp", locale: locale)
    }

    private func final(_ result: String) -> some View {
        ZStack {
            canvasDark.ignoresSafeArea()
            if snapshot.confirmedWearerWin, interactive {
                VictoryAuraOverlay(
                    startedAt: reduceMotion ? nil : store.victoryAt,
                    reduceMotion: reduceMotion
                )
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }

            let otherGames = store.offers?.activeGames?.filter { $0.game != snapshot.game.reference } ?? []
            let competitionSetup = store.competitionSetup(for: snapshot.game.competitionId)
            let canSwitchOpponent = snapshot.competitionOpen && !snapshot.isOperator && otherGames.isEmpty &&
                ((competitionSetup?.opponents.count ?? 0) > 1 || competitionSetup == nil)
            let dualActions = canSwitchOpponent && (snapshot.canRematch || store.pendingAction == .rematch)

            VStack(spacing: dualActions ? 4 : 6) {
                Text(result)
                    .font(UchivaFont.heading(15, relativeTo: .headline))
                    .multilineTextAlignment(.center)
                    .foregroundStyle(snapshot.confirmedWearerWin ? Color(uchiva: 0xFFD1DA) : ink)
                    .lineLimit(2)

                Text(ordered.map { String($0.score) }.joined(separator: " – "))
                    .font(UchivaFont.score(dualActions ? 52 : 58, relativeTo: .largeTitle))
                    .monospacedDigit()
                    .lineLimit(1)
                    .minimumScaleFactor(0.65)
                    .scaleEffect(victoryStamped ? 1.0 : (snapshot.confirmedWearerWin && !reduceMotion ? 0.8 : 1.0))
                    .animation(.spring(response: 0.45, dampingFraction: 0.58), value: victoryStamped)

                Text(ordered.map(\.name).joined(separator: " · "))
                    .font(UchivaFont.subheading(12, relativeTo: .caption))
                    .foregroundStyle(mutedInk)
                    .lineLimit(1)

                VStack(spacing: 5) {
                    if otherGames.count == 1, let activeGame = otherGames.first {
                        Button(watchLocalized("watch.resume_game", locale: locale)) { store.select(activeGame.game) }
                            .watchGlassButton(prominent: true)
                            .tint(wearerCranberry)
                    } else if !otherGames.isEmpty {
                        Button(watchLocalized("watch.games", locale: locale), action: store.leave)
                            .watchGlassButton(prominent: true)
                            .tint(wearerCranberry)
                    } else if snapshot.canRematch || store.pendingAction == .rematch {
                        Button(watchLocalized(
                            store.pendingAction == .rematch ? "watch.checking_rematch" : "watch.rematch",
                            locale: locale
                        )) { store.manage(.rematch) }
                            .watchGlassButton(prominent: true)
                            .tint(wearerCranberry)
                            .disabled(store.pendingAction != nil || !interactive)
                    } else if !canSwitchOpponent {
                        Button(watchLocalized("watch.games", locale: locale), action: store.leave)
                            .watchGlassButton(prominent: false)
                    }
                    if canSwitchOpponent {
                        Button {
                            store.openRoster(for: snapshot.game.competitionId)
                        } label: {
                            HStack(spacing: 5) {
                                Text(watchLocalized("watch.next_opponent", locale: locale))
                                if let free = competitionSetup?.availableCount, free > 0 {
                                    Text(watchLocalized("watch.free_count \(free)", locale: locale))
                                        .font(.system(size: 9.5, weight: .bold))
                                        .foregroundStyle(Color(uchiva: 0x6EE7B7))
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 1.5)
                                        .background(Color(uchiva: 0x34D399).opacity(0.18), in: Capsule())
                                }
                            }
                        }
                        .watchGlassButton(prominent: !(snapshot.canRematch || store.pendingAction == .rematch))
                        .tint(wearerCranberry)
                        .disabled(!interactive)
                    }
                }
                .padding(.top, 4)
            }
            .padding(.horizontal, 14)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .onAppear {
            if snapshot.confirmedWearerWin {
                victoryStamped = true
            }
        }
        .onChange(of: store.victoryAt) { _, next in
            if next != nil {
                victoryStamped = false
                DispatchQueue.main.async { victoryStamped = true }
            }
        }
    }

    private var actions: some View {
        List {
            Section(watchLocalized("watch.game_actions", locale: locale)) {
                if let result = snapshot.watchResultText(locale: locale) {
                    Text(result).font(.caption).foregroundStyle(mutedInk)
                }
                if let text = statusPillText { Text(text).font(.caption2).foregroundStyle(mutedInk) }
                if store.queuedCount > 0 || store.pendingAction != nil {
                    Button(watchLocalized("watch.check_saved_score", locale: locale), action: store.kick)
                }
                if snapshot.competitionOpen {
                    if snapshot.isCourtside && snapshot.result == nil {
                        Text(watchLocalized("watch.scored_on_courtside", locale: locale))
                            .font(.caption)
                            .foregroundStyle(mutedInk)
                    }
                    if snapshot.isOperator && !snapshot.isCourtside && snapshot.result == nil {
                        Button {
                            store.toggleSwappedPlayers()
                            touchedActionPage = UUID()
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(watchLocalized("watch.swap_players", locale: locale))
                                if ordered.count == 2 {
                                    Text("\(ordered[0].name) ↔ \(ordered[1].name)")
                                        .font(.caption2)
                                        .foregroundStyle(mutedInk)
                                }
                            }
                        }
                    }
                    if snapshot.canChangeScoringMode == true || (snapshot.modeVersion ?? 0) > 0 {
                        Text((snapshot.scoringMode ?? .single).watchTitle(locale: locale))
                            .font(.caption)
                            .foregroundStyle(mutedInk)
                    }
                    if snapshot.twoWatch && snapshot.result == nil {
                        Button {
                            choosingGesture = true
                            touchedActionPage = UUID()
                        } label: {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(watchLocalized("watch.scoring_gesture", locale: locale))
                                Text(watchLocalized(
                                    store.swipeForPoint ? "watch.swipe_left_to_score" : "watch.tap_to_score",
                                    locale: locale
                                ))
                                .font(.caption2)
                                .foregroundStyle(mutedInk)
                            }
                        }
                    }
                    if snapshot.canChangeScoringMode == true {
                        Button(watchLocalized(
                            snapshot.twoWatch ? "watch.switch_to_one_scorer" : "watch.enable_two_watch",
                            locale: locale
                        )) { manage(.scoringMode) }
                            .disabled(store.pendingAction != nil)
                    }
                    if store.pendingAction == .scoringMode {
                        Text(watchLocalized("watch.checking_scoring_mode", locale: locale))
                            .font(.caption2)
                            .foregroundStyle(mutedInk)
                    }
                    if snapshot.canTakeOver {
                        Button(watchLocalized("watch.score_from_this_watch", locale: locale)) { manage(.takeover) }
                            .disabled(store.pendingAction != nil || store.queuedCount > 0)
                    }
                    if snapshot.twoWatch && store.queuedCount > 0 && store.canHold {
                        Button(watchLocalized("watch.undo_waiting_point", locale: locale), action: store.hold)
                    } else if let undo = snapshot.undo {
                        Button { manage(.undo) } label: {
                            VStack(alignment: .leading) {
                                Text(watchLocalized("watch.undo", locale: locale))
                                Text(undo.watchLabel(locale: locale)).font(.caption2).foregroundStyle(mutedInk)
                            }
                        }
                        .disabled(store.pendingAction != nil || store.queuedCount > 0)
                    }
                    if let redo = snapshot.redo {
                        Button { manage(.redo) } label: {
                            VStack(alignment: .leading) {
                                Text(watchLocalized("watch.redo", locale: locale))
                                Text(redo.watchLabel(locale: locale)).font(.caption2).foregroundStyle(mutedInk)
                            }
                        }
                        .disabled(store.pendingAction != nil || store.queuedCount > 0)
                    }
                }
                if snapshot.canAbandon == true {
                    Button(watchLocalized("watch.abandon_game", locale: locale), role: .destructive) {
                        confirmingAbandon = true
                        touchedActionPage = UUID()
                    }
                    .disabled(store.pendingAction != nil || store.queuedCount > 0)
                }
                if snapshot.canFinish {
                    Button(watchLocalized("watch.finish", locale: locale)) { manage(.finish) }
                        .disabled(store.pendingAction != nil || store.queuedCount > 0)
                }
            }
            Section {
                Button(watchLocalized("watch.back_to_score", locale: locale)) { withAnimation { page = 0 } }
                Button(watchLocalized("watch.games", locale: locale), action: store.leave)
                Button(action: store.toggleVictoryHaptics) {
                    LabeledContent(
                        watchLocalized("settings.victory_haptics", locale: locale),
                        value: watchLocalized(store.victoryHaptics ? "common.on" : "common.off", locale: locale)
                    )
                }
                Button {
                    choosingLanguage = true
                    touchedActionPage = UUID()
                } label: {
                    LabeledContent(
                        watchLocalized("language.title", locale: locale),
                        value: "\(localeStore.currentFlag) \(localeStore.effectiveLanguage.code.uppercased())"
                    )
                }
            }
        }
        .containerBackground(Color(uchiva: UchivaTokens.Dark.panel).gradient, for: .tabView)
    }

    private var gestureSelection: some View {
        List {
            Section(watchLocalized("watch.scoring_gesture", locale: locale)) {
                gestureChoice(watchLocalized("watch.tap_to_score", locale: locale), swipe: false)
                gestureChoice(watchLocalized("watch.swipe_left_to_score", locale: locale), swipe: true)
                Button(watchLocalized("common.back_to_actions", locale: locale), action: closeSelection)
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
            Section(watchLocalized("watch.abandon_game_confirm", locale: locale)) {
                Text(watchLocalized("watch.abandon_game_message", locale: locale))
                    .font(.caption)
                    .foregroundStyle(mutedInk)
                Button(watchLocalized("watch.abandon_game", locale: locale), role: .destructive) {
                    store.manage(.abandon)
                    closeSelection()
                }
                .disabled(snapshot.canAbandon != true || store.pendingAction != nil || store.queuedCount > 0)
                Button(watchLocalized("common.cancel", locale: locale), action: closeSelection)
            }
        }
        .containerBackground(Color(uchiva: UchivaTokens.Dark.panel).gradient, for: .tabView)
    }

    private func closeSelection() {
        choosingGesture = false
        choosingLanguage = false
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

    private func scoringGesture(width: Double, height: Double) -> some Gesture {
        SpatialEventGesture()
            .onChanged { events in sample(events) }
            .onEnded { events in
                sample(events)
                defer { resetGesture() }
                guard interactive, !canceled, let start else { return }
                if snapshot.isOperator {
                    let cardAreaHeight = max(1, height - 30)
                    switch WatchGesture.classifyOperator(samples, cardAreaHeight: cardAreaHeight, contacts: contacts.count, released: released) {
                    case .topCardPoint: store.operatorPoint(top: true, beganAt: start)
                    case .bottomCardPoint: store.operatorPoint(top: false, beganAt: start)
                    case .hold: store.hold()
                    case .management: showManagement()
                    default: break
                    }
                } else {
                    switch WatchGesture.classify(samples, width: width, contacts: contacts.count, released: released) {
                    case .wearerPoint: store.scoreGesture(swipe: false, beganAt: start)
                    case .opponentPoint: store.scoreGesture(swipe: true, beganAt: start)
                    case .hold: store.hold()
                    case .management: showManagement()
                    default: break
                    }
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
