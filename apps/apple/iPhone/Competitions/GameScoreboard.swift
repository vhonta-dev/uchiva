import SwiftUI
import UchivaCore
#if canImport(UIKit)
import UIKit
#endif

struct GameScoreboard: View {
    let reference: GameReference
    let historyOnly: Bool
    let viewer: Player
    let store: CompetitionStore
    let directory: Directory
    let openRematch: (GameReference) -> Void
    let close: () -> Void

    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @Environment(\.locale) private var locale
    @State private var enteredAtRevision: Int?
    @State private var history: RallyHistory?
    @State private var historyError: Error?
    @State private var confirmAbandon = false
    @State private var takeoverNoticeVersion: Int?
    @State private var showRallies = false
    @State private var sawLive = false
    @State private var celebrated = false
    @State private var scoreTapCount = 0
    @State private var swappedSides = false
    @State private var courtsideFullscreen = false
    @ScaledMetric(relativeTo: .largeTitle) private var scoreSize: CGFloat = 72

    private var competition: Competition? { store.saved[reference.competitionId] }
    private var game: CompetitionGame? { competition?.games?.first { $0.id == reference.gameId } }
    private var awaiting: GameCommand? { store.pending?.game == reference ? store.pending : nil }
    private var isCourtsideOverlay: Bool {
        guard !historyOnly, let game, game.isCourtside else { return false }
        return store.courtsideLocked || (courtsideFullscreen && game.creatorId == viewer.id)
    }

    var body: some View {
        Group {
            if isCourtsideOverlay, let competition, let game {
                courtsideOverlay(game, competition: competition)
            } else {
                standardBody
            }
        }
        .navigationBarBackButtonHidden(isCourtsideOverlay)
        .toolbar(isCourtsideOverlay ? .hidden : .automatic, for: .navigationBar)
        .toolbar(isCourtsideOverlay ? .hidden : .automatic, for: .tabBar)
        .sensoryFeedback(.impact(weight: .medium), trigger: scoreTapCount)
        .task(id: scenePhase) {
            updateIdleTimer()
            guard scenePhase == .active else { return }
            if enteredAtRevision == nil {
                if let existing = store.saved[reference.competitionId] {
                    enteredAtRevision = existing.revision ?? 0
                }
            }
            await store.refreshForDisplay(reference.competitionId)
            if enteredAtRevision == nil, let fresh = store.saved[reference.competitionId] {
                enteredAtRevision = fresh.revision ?? 0
            }
            await store.watch(reference.competitionId)
        }
        .task(id: historyOnly || showRallies || game?.status == .finished || game?.status == .abandoned
              ? game.map { $0.historyVersion ?? -1 } : nil) {
            if historyOnly || showRallies || game?.status == .finished || game?.status == .abandoned {
                await loadHistory()
            }
        }
        .onChange(of: game?.status) { _, status in
            if status == .live { sawLive = true }
            syncCourtsideMode()
            syncLiveActivity()
        }
        .onChange(of: game?.scoringMode) { _, _ in
            syncCourtsideMode()
            syncLiveActivity()
        }
        .onAppear {
            if game?.status == .live { sawLive = true }
            syncCourtsideMode()
            syncLiveActivity()
        }
        .onDisappear {
            setIdleTimer(disabled: false)
        }
        .onChange(of: competition?.revision) { _, revision in
            syncLiveActivity()
            guard let revision, let game, let competition else { return }
            if enteredAtRevision == nil {
                enteredAtRevision = revision
                return
            }
            guard !historyOnly, let baseline = enteredAtRevision,
                  game.creatorId == viewer.id || game.players.contains(where: { $0.id == viewer.id }) else { return }
            if let successor = competition.successor(of: game), (successor.createdRevision ?? 0) > baseline {
                openRematch(GameReference(competitionId: competition.id, gameId: successor.id))
            } else if (game.dismissalRevision ?? 0) > baseline {
                store.courtsideLocked = false
                close()
            }
        }
        .confirmationDialog(
            localized("game.abandon_confirm_title", locale: locale),
            isPresented: $confirmAbandon,
            titleVisibility: .visible
        ) {
            Button(localized("game.abandon_game", locale: locale), role: .destructive) { submit(.abandon) }
        } message: {
            Text(localized("game.abandon_confirm_message", locale: locale))
        }
    }

    private var standardBody: some View {
        ScrollView {
            VStack(spacing: 14) {
                if let competition, let game {
                    matchHeader(game, competition: competition)
                    scoreCards(game, competition: competition)
                    if !historyOnly { controls(game, competition: competition) }
                    if historyOnly || game.status != .live {
                        rallies(game, competition: competition)
                    } else {
                        DisclosureGroup(localized("game.rally_history", locale: locale), isExpanded: $showRallies) {
                            if showRallies {
                                Divider().padding(.vertical, 6)
                                rallies(game, competition: competition, embedded: true)
                            }
                        }
                        .font(UchivaFont.subheading(15, relativeTo: .headline))
                        .foregroundStyle(UchivaColor.text)
                        .padding(14)
                        .background(UchivaColor.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 16, style: .continuous)
                                .stroke(UchivaColor.border, lineWidth: 1)
                        )
                    }
                } else if let problem = store.problem {
                    ContentUnavailableView(
                        localized("game.unavailable", locale: locale),
                        systemImage: "exclamationmark.circle",
                        description: Text(problem)
                    )
                } else if competition != nil {
                    ContentUnavailableView(
                        localized("game.unavailable", locale: locale),
                        systemImage: "exclamationmark.circle"
                    )
                } else {
                    ProgressView(localized("game.loading_scoreboard", locale: locale)).frame(maxWidth: .infinity)
                }
                if let problem = store.problem, game != nil {
                    Text(problem)
                        .font(.footnote)
                        .foregroundStyle(UchivaColor.abandonedFg)
                        .padding(12)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(UchivaColor.abandonedBg, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                }
            }
            .padding(16)
            .frame(maxWidth: 760)
            .frame(maxWidth: .infinity)
        }
        .background(UchivaColor.panel.ignoresSafeArea())
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                if let competition, let game {
                    navStatusPill(game, competition: competition)
                }
            }
            ToolbarItemGroup(placement: .primaryAction) {
                Button(localized("common.refresh", locale: locale), systemImage: "arrow.clockwise") {
                    Task { await store.refreshForDisplay(reference.competitionId) }
                }
                if let competition, let game, !historyOnly, hasOverflowActions(game, competition: competition) {
                    overflowMenu(game, competition: competition)
                }
            }
        }
        .refreshable { await store.refreshForDisplay(reference.competitionId) }
    }

    private func navStatusPill(_ game: CompetitionGame, competition: Competition) -> some View {
        let dotColor: Color = switch game.status {
        case .live: UchivaColor.liveFg
        case .finished: UchivaColor.finishedFg
        case .abandoned: UchivaColor.abandonedFg
        }
        return HStack(spacing: 6) {
            Circle().fill(dotColor).frame(width: 6, height: 6)
            Text(game.status == .live ? localized("game.status.live", locale: locale) : game.result(in: competition, locale: locale))
                .font(.caption.weight(.bold))
                .lineLimit(1)
            ElapsedGameTime(start: game.createdAt, end: game.endedAt, live: game.status == .live)
        }
        .foregroundStyle(UchivaColor.text)
        .padding(.horizontal, 12)
        .padding(.vertical, 6)
        .uchivaGlassCapsule()
    }

    private func matchHeader(_ game: CompetitionGame, competition: Competition) -> some View {
        let matchup: String = {
            if game.players.count == 2 {
                return localized(
                    "game.matchup \(competition.playerName(game.players[0].id, locale: locale)) \(competition.playerName(game.players[1].id, locale: locale))",
                    locale: locale
                )
            }
            return game.players.map { competition.playerName($0.id, locale: locale) }.joined(separator: " · ")
        }()
        let isOperatorScoring = game.creatorId == viewer.id && !game.players.contains(where: { $0.id == viewer.id })
        let scorerIsOperator = !game.players.contains(where: { $0.id == game.creatorId })
        return VStack(spacing: 4) {
            Text(matchup)
                .font(UchivaFont.heading(22, relativeTo: .title2))
                .foregroundStyle(UchivaColor.text)
                .multilineTextAlignment(.center)
            if isOperatorScoring || scorerIsOperator {
                Text(
                    isOperatorScoring
                        ? localized("game.operator_keeping_score", locale: locale)
                        : localized("game.operator_named \(competition.playerName(game.creatorId, locale: locale))", locale: locale)
                )
                .font(.caption.weight(.semibold))
                .foregroundStyle(isOperatorScoring ? UchivaColor.action : UchivaColor.mutedText)
                .padding(.horizontal, 10)
                .padding(.vertical, 3)
                .background(UchivaColor.secondary, in: Capsule())
            }
            Text(localized("game.rules_subtitle \(competition.name) \(game.target)", locale: locale))
                .font(.footnote)
                .foregroundStyle(UchivaColor.mutedText)
                .multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
    }

    private func scoreCards(_ game: CompetitionGame, competition: Competition) -> some View {
        let canScore = !historyOnly && competition.isOpen && game.creatorId == viewer.id && game.status == .live && !game.twoWatch
        let isOperatorScoring = canScore && !game.players.contains(where: { $0.id == viewer.id })
        let displayed = ((isOperatorScoring || game.isCourtside) && swappedSides) ? Array(game.players.reversed()) : game.players
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 10))
            : AnyLayout(HStackLayout(alignment: .top, spacing: 10))
        return VStack(spacing: 10) {
            layout {
                ForEach(Array(displayed.enumerated()), id: \.element.id) { index, score in
                    scoreCard(score, index: index, game: game, competition: competition, canScore: canScore)
                }
            }
            if game.isCourtside && canScore {
                Button {
                    courtsideFullscreen = true
                } label: {
                    Label(localized("game.open_courtside_screen", locale: locale), systemImage: "rectangle.split.2x1")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(UchivaColor.action)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 7)
                        .uchivaGlassCapsule(interactive: true)
                }
                .buttonStyle(.plain)
            }
            if isOperatorScoring || (game.isCourtside && canScore) {
                Button {
                    swappedSides.toggle()
                } label: {
                    Label(localized("game.swap_table_sides", locale: locale), systemImage: "arrow.left.arrow.right")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(UchivaColor.text)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 7)
                        .uchivaGlassCapsule(interactive: true)
                }
                .buttonStyle(.plain)
            }
            if competition.isOpen, game.status == .live, game.switchHands == true {
                Label(localized("game.switch_hands", locale: locale), systemImage: "arrow.left.arrow.right")
                    .font(.callout.weight(.semibold))
                    .foregroundStyle(UchivaColor.liveFg)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 10)
                    .frame(maxWidth: .infinity)
                    .background(UchivaColor.liveBg, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            }
        }
    }

    @ViewBuilder
    private func scoreCard(
        _ score: CompetitionGame.Score,
        index: Int,
        game: CompetitionGame,
        competition: Competition,
        canScore: Bool
    ) -> some View {
        let isServing = competition.isOpen && game.nextServer == score.id
        let isWinner = game.status == .finished && game.winnerId == score.id
        let emphasized = isServing || isWinner
        let accent = index == 0 ? UchivaColor.chartFirst : UchivaColor.chartSecond
        let name = competition.playerName(score.id, locale: locale)
        let cardContent = VStack(spacing: 6) {
            if let player = competition.roster.first(where: { $0.id == score.id }) {
                PlayerAvatar(player: player, directory: directory, size: 42, tintIndex: index)
            }
            Text(name)
                .font(UchivaFont.heading(17, relativeTo: .headline))
                .foregroundStyle(UchivaColor.text)
                .multilineTextAlignment(.center)
                .lineLimit(2)
            if competition.roster.first(where: { $0.id == score.id })?.isGuest == true {
                Text(localized("role.guest", locale: locale))
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(UchivaColor.mutedText)
            }
            Group {
                if isWinner {
                    Text(localized("game.winner", locale: locale))
                        .font(.caption.weight(.bold))
                        .foregroundStyle(UchivaColor.action)
                } else if isServing {
                    HStack(spacing: 5) {
                        Circle().fill(UchivaColor.action).frame(width: 6, height: 6)
                        Text(localized("game.serves_next", locale: locale))
                    }
                    .font(.caption.weight(.bold))
                    .foregroundStyle(UchivaColor.action)
                } else {
                    Text(" ").font(.caption.weight(.bold))
                }
            }
            .frame(minHeight: 16)
            .accessibilityHidden(!isServing && !isWinner)

            Text(score.score, format: .number)
                .font(UchivaFont.score(scoreSize, relativeTo: .largeTitle)).monospacedDigit()
                .foregroundStyle(UchivaColor.text)
                .contentTransition(.numericText())
                .animation(.snappy(duration: 0.22), value: score.score)
                .lineLimit(1)
                .minimumScaleFactor(0.5)

            if canScore {
                Text(localized("game.plus_one_point", locale: locale))
                    .font(.caption.weight(.bold))
                    .foregroundStyle(accent)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 5)
                    .background(accent.opacity(0.16), in: Capsule())
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 16)
        .frame(maxWidth: .infinity)
        .background(UchivaColor.playerTint(index), in: RoundedRectangle(cornerRadius: 18, style: .continuous))
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(emphasized ? UchivaColor.action : UchivaColor.border, lineWidth: emphasized ? 1.5 : 1)
        )
        .overlay {
            ChampionshipSweepOverlay(
                active: isWinner,
                animate: sawLive && !celebrated,
                cornerRadius: 18,
                onCelebrated: { celebrated = true }
            )
        }

        if canScore {
            Button {
                scoreTapCount += 1
                submit(.points, body: .init(playerId: score.id, actionId: GameCommand.id(), modeVersion: game.modeVersion))
            } label: {
                cardContent
            }
            .buttonStyle(.plain)
            .disabled(store.working || awaiting != nil)
            .accessibilityLabel(localized("game.add_point_a11y \(name) \(score.score)", locale: locale))
        } else {
            cardContent
                .accessibilityElement(children: .combine)
        }
    }

    private func hasOverflowActions(_ game: CompetitionGame, competition: Competition) -> Bool {
        guard competition.isOpen, game.status == .live else { return false }
        let scorer = game.creatorId == viewer.id
        let participates = game.players.contains { $0.id == viewer.id }
        let isOperator = competition.roster.first(where: { $0.id == viewer.id })?.isOperator == true
        let canSwitchMode = scorer
        let canTakeOver = (participates || isOperator) && !scorer && !game.twoWatch
        let canAbandon = competition.organizer?.id == viewer.id || participates || scorer
        return canSwitchMode || canTakeOver || canAbandon
    }

    private func overflowMenu(_ game: CompetitionGame, competition: Competition) -> some View {
        let scorer = game.creatorId == viewer.id
        let participates = game.players.contains { $0.id == viewer.id }
        let isOperator = competition.roster.first(where: { $0.id == viewer.id })?.isOperator == true
        let hasGuest = game.players.contains { score in competition.roster.first(where: { $0.id == score.id })?.isGuest == true }
        let canSwitchTwoWatch = scorer && participates && !hasGuest
        let canTakeOver = (participates || isOperator) && !scorer && !game.twoWatch
        let canAbandon = competition.organizer?.id == viewer.id || participates || scorer
        return Menu {
            if canSwitchTwoWatch {
                Button(localized(game.twoWatch ? "game.switch_to_one_scorer" : "game.enable_two_watch", locale: locale)) {
                    submit(.scoringMode, body: .init(
                        actionId: GameCommand.id(), modeVersion: game.modeVersion ?? 0,
                        mode: game.twoWatch ? .single : .twoWatch
                    ))
                }
            }
            if scorer {
                Button(localized(game.isCourtside ? "game.switch_to_one_scorer" : "game.switch_to_courtside", locale: locale)) {
                    submit(.scoringMode, body: .init(
                        actionId: GameCommand.id(), modeVersion: game.modeVersion ?? 0,
                        mode: game.isCourtside ? .single : .courtside
                    ))
                }
            }
            if canTakeOver {
                Button(localized("game.take_over_scoring", locale: locale)) {
                    submit(.scorer, body: .init(modeVersion: game.modeVersion))
                }
            }
            if canAbandon {
                Divider()
                Button(localized("game.abandon_game", locale: locale), role: .destructive) { confirmAbandon = true }
            }
        } label: {
            Image(systemName: "ellipsis.circle")
                .accessibilityLabel(localized("game.match_options_a11y", locale: locale))
        }
        .disabled(store.working || awaiting != nil)
    }

    @ViewBuilder private func controls(_ game: CompetitionGame, competition: Competition) -> some View {
        let participates = game.players.contains { $0.id == viewer.id }
        let scorer = game.creatorId == viewer.id
        let successor = competition.successor(of: game)
        let canScore = competition.isOpen && scorer && game.status == .live && !game.twoWatch

        VStack(spacing: 12) {
            if let awaiting {
                Button(awaiting.action.localizedRetryLabel(locale: locale)) { submit(awaiting.action, body: awaiting.body) }
                    .uchivaGlassButton(prominent: true)
                    .tint(UchivaColor.action)
                    .disabled(store.working)
            }

            if competition.isOpen, scorer || (game.twoWatch && participates), successor == nil, let history = game.history {
                UchivaGlassBar(spacing: 8) {
                    HStack(spacing: 8) {
                        correction(.undo, history.undo, version: history.version, modeVersion: game.modeVersion)
                        correction(.redo, history.redo, version: history.version, modeVersion: game.modeVersion)
                    }
                }
            }

            if competition.isOpen, game.status == .live {
                let hint: String = {
                    if canScore { return localized("game.hint.tap_card", locale: locale) }
                    if game.twoWatch { return localized("game.hint.two_watch", locale: locale) }
                    if participates && !scorer {
                        return localized("game.hint.other_scoring \(competition.playerName(game.creatorId, locale: locale))", locale: locale)
                    }
                    return (game.scoringMode ?? .single).localizedTitle(locale: locale)
                }()
                Text(hint)
                    .font(.caption.weight(.medium))
                    .foregroundStyle(UchivaColor.mutedText)
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(UchivaColor.secondary, in: Capsule())

                if let takeoverNoticeVersion, takeoverNoticeVersion == game.modeVersion {
                    Text(localized("game.takeover_notice", locale: locale))
                        .font(.footnote)
                        .foregroundStyle(UchivaColor.mutedText)
                        .multilineTextAlignment(.center)
                }
            }

            if scorer, successor == nil, game.status == .finished, game.winnerId != nil,
               let version = game.historyVersion {
                let isOperator = competition.roster.first(where: { $0.id == viewer.id })?.isOperator == true
                UchivaGlassBar(spacing: 10) {
                    HStack(spacing: 10) {
                        if competition.isOpen && (participates || isOperator) {
                            Button(localized("game.rematch", locale: locale)) {
                                submit(.rematch, body: .init(actionId: GameCommand.id(), expectedHistoryVersion: version))
                            }
                            .frame(maxWidth: .infinity)
                            .uchivaGlassButton(prominent: true)
                            .tint(UchivaColor.action)
                        }
                        if game.dismissalRevision == nil {
                            Button(localized("game.finish", locale: locale)) {
                                submit(.dismiss, body: .init(expectedHistoryVersion: version))
                            }
                            .frame(maxWidth: .infinity)
                            .uchivaGlassButton(prominent: false)
                        }
                    }
                }
            }
        }
        .disabled(store.working || awaiting != nil)
    }

    private func correction(
        _ action: GameCommand.Action, _ target: CompetitionGame.Correction?, version: Int, modeVersion: Int?
    ) -> some View {
        Button {
            guard let target else { return }
            submit(action, body: .init(actionId: GameCommand.id(), targetId: target.targetId, expectedSequence: version, modeVersion: modeVersion))
        } label: {
            VStack(spacing: 1) {
                Text(action.localizedLabel(locale: locale)).font(.subheadline.weight(.semibold))
                Text(target?.localizedLabel(locale: locale) ?? localized("common.none", locale: locale))
                    .font(.caption2)
                    .foregroundStyle(UchivaColor.mutedText)
                    .lineLimit(1)
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .padding(.horizontal, 10)
            .foregroundStyle(target == nil ? UchivaColor.mutedText.opacity(0.5) : UchivaColor.text)
            .uchivaGlassCapsule(interactive: target != nil)
        }
        .buttonStyle(.plain)
        .disabled(target == nil)
    }

    private func rallies(_ game: CompetitionGame, competition: Competition, embedded: Bool = false) -> some View {
        RallyPanel(
            players: game.players.map { ($0.id, competition.playerName($0.id, locale: locale)) },
            rows: history?.rallies.map(\.scores),
            finished: game.status == .finished,
            problem: historyError.map { localizedErrorText($0, locale: locale) },
            embedded: embedded,
            retry: { Task { await loadHistory() } }
        )
    }

    private func loadHistory() async {
        guard let game else { return }
        let version = game.historyVersion
        historyError = nil
        do {
            let history = try await store.client.history(reference)
            guard !Task.isCancelled, self.game?.historyVersion == version,
                  history.gameId == reference.gameId, history.historyVersion >= (version ?? 0) else { return }
            self.history = history
        } catch is CancellationError { }
        catch let failure as APIError where failure.status == 404 {
            history = nil
            await store.refreshForDisplay(reference.competitionId)
        }
        catch { historyError = error }
    }

    private func syncCourtsideMode() {
        let live = competition?.isOpen == true && game?.status == .live
        if game?.isCourtside == true && live && game?.creatorId == viewer.id {
            courtsideFullscreen = true
        } else if game?.isCourtside != true {
            courtsideFullscreen = false
            store.courtsideLocked = false
        }
        updateIdleTimer()
    }

    private func updateIdleTimer() {
        let live = competition?.isOpen == true && game?.status == .live
        let keepAwake = scenePhase == .active && !historyOnly && game?.isCourtside == true && live && game?.creatorId == viewer.id
        setIdleTimer(disabled: keepAwake)
    }

    private func setIdleTimer(disabled: Bool) {
        #if canImport(UIKit)
        UIApplication.shared.isIdleTimerDisabled = disabled
        #endif
    }

    @ViewBuilder
    private func courtsideOverlay(_ game: CompetitionGame, competition: Competition) -> some View {
        let live = competition.isOpen && game.status == .live
        let scorer = game.creatorId == viewer.id
        let canScore = live && scorer && !game.twoWatch
        let displayed = swappedSides ? Array(game.players.reversed()) : game.players
        let endedRemotely = !live && (game.status == .abandoned || !competition.isOpen)
        let successor = competition.successor(of: game)
        let participates = game.players.contains { $0.id == viewer.id }
        let isOperator = competition.roster.first(where: { $0.id == viewer.id })?.isOperator == true
        let totalPoints = game.players.reduce(0) { $0 + $1.score }
        let isDeuce = game.players.count == 2 && game.players.allSatisfy { $0.score >= game.target - 1 }
        let servesLeft = isDeuce ? 1 : (2 - (totalPoints % 2))
        let undoTarget = (competition.isOpen && scorer && successor == nil) ? game.history?.undo : nil
        let redoTarget = (competition.isOpen && scorer && successor == nil) ? game.history?.redo : nil
        let canEditHistory = competition.isOpen && scorer && successor == nil && game.history != nil

        VStack(spacing: 12) {
            HStack(spacing: 8) {
                if !store.courtsideLocked {
                    Button {
                        courtsideFullscreen = false
                    } label: {
                        Label(localized("game.courtside.standard", locale: locale), systemImage: "chevron.left")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(UchivaColor.text)
                            .padding(.horizontal, 12)
                            .padding(.vertical, 8)
                            .uchivaGlassCapsule(interactive: true)
                    }
                    .buttonStyle(.plain)
                }
                navStatusPill(game, competition: competition)
                if horizontalSizeClass == .regular {
                    Text(localized("game.courtside.header_to \(competition.name) \(game.target)", locale: locale))
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(UchivaColor.mutedText)
                        .lineLimit(1)
                        .padding(.leading, 4)
                }
                Spacer(minLength: 6)
                if store.courtsideLocked {
                    if endedRemotely {
                        Button(localized("game.courtside.unlock", locale: locale)) {
                            store.courtsideLocked = false
                            courtsideFullscreen = false
                            close()
                        }
                        .uchivaGlassButton(prominent: true)
                        .tint(UchivaColor.action)
                    } else {
                        HoldToUnlockPill {
                            store.courtsideLocked = false
                        }
                    }
                } else {
                    Button {
                        store.courtsideLocked = true
                    } label: {
                        Label(localized("game.courtside.lock_screen", locale: locale), systemImage: "lock.fill")
                            .font(.subheadline.weight(.semibold))
                    }
                    .uchivaGlassButton(prominent: true)
                    .tint(UchivaColor.action)
                }
            }

            if live && game.switchHands == true {
                Label(localized("game.switch_hands", locale: locale), systemImage: "arrow.left.arrow.right")
                    .font(.callout.weight(.bold))
                    .foregroundStyle(UchivaColor.liveFg)
                    .padding(.horizontal, 14)
                    .padding(.vertical, 8)
                    .frame(maxWidth: .infinity)
                    .background(UchivaColor.liveBg, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
            }

            GeometryReader { geo in
                let sideBySide = geo.size.width > geo.size.height
                let compactHeight = geo.size.height < 300
                let isTablet = min(geo.size.width, geo.size.height) >= 560
                let fontSize: CGFloat = compactHeight
                    ? 68
                    : (isTablet && sideBySide ? 184 : (isTablet ? 144 : (sideBySide ? 96 : 88)))
                let nameSize: CGFloat = compactHeight ? 18 : (isTablet ? 26 : 22)
                let avatarSize: CGFloat = compactHeight ? 28 : (isTablet ? 38 : 34)
                let layout = sideBySide
                    ? AnyLayout(HStackLayout(spacing: 12))
                    : AnyLayout(VStackLayout(spacing: 12))
                layout {
                    ForEach(Array(displayed.enumerated()), id: \.element.id) { index, score in
                        let originalIndex = game.players.firstIndex(where: { $0.id == score.id }) ?? index
                        let isServing = live && game.nextServer == score.id
                        let isWinner = game.status == .finished && game.winnerId == score.id
                        let accent = originalIndex == 0 ? UchivaColor.chartFirst : UchivaColor.chartSecond
                        let player = competition.roster.first(where: { $0.id == score.id })
                        let name = competition.playerName(score.id, locale: locale)
                        let tile = VStack(spacing: compactHeight ? 4 : 10) {
                            Spacer(minLength: 4)
                            HStack(spacing: 8) {
                                if let player {
                                    PlayerAvatar(player: player, directory: directory, size: avatarSize, tintIndex: originalIndex)
                                }
                                Text(name)
                                    .font(UchivaFont.heading(nameSize, relativeTo: .title2))
                                    .foregroundStyle(UchivaColor.text)
                                    .lineLimit(1)
                                if player?.isGuest == true {
                                    Text(localized("role.guest", locale: locale))
                                        .font(.caption2.weight(.semibold))
                                        .foregroundStyle(UchivaColor.mutedText)
                                        .padding(.horizontal, 7)
                                        .padding(.vertical, 2)
                                        .overlay(Capsule().stroke(UchivaColor.border, style: StrokeStyle(lineWidth: 1, dash: [3])))
                                }
                            }
                            HStack(spacing: 6) {
                                if isServing {
                                    HStack(spacing: 4) {
                                        Circle()
                                            .fill(accent)
                                            .frame(width: 7, height: 7)
                                        Circle()
                                            .fill(accent.opacity(servesLeft >= 2 ? 1.0 : 0.24))
                                            .frame(width: 7, height: 7)
                                    }
                                    Text(localized("game.serves_next", locale: locale))
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(accent)
                                } else if isWinner {
                                    Text(localized("game.winner_star", locale: locale))
                                        .font(.subheadline.weight(.bold))
                                        .foregroundStyle(accent)
                                } else {
                                    Text(" ")
                                        .font(.subheadline.weight(.bold))
                                }
                            }
                            .frame(minHeight: 20)
                            Text(score.score, format: .number)
                                .font(UchivaFont.score(fontSize, relativeTo: .largeTitle))
                                .monospacedDigit()
                                .foregroundStyle(UchivaColor.text)
                                .contentTransition(.numericText())
                                .lineLimit(1)
                                .minimumScaleFactor(0.45)
                            if canScore {
                                Text(localized("game.plus_one_point", locale: locale))
                                    .font(.callout.weight(.bold))
                                    .foregroundStyle(.white)
                                    .padding(.horizontal, 22)
                                    .padding(.vertical, compactHeight ? 6 : 9)
                                    .background(accent, in: Capsule())
                                    .padding(.top, compactHeight ? 2 : 6)
                            }
                            Spacer(minLength: 4)
                        }
                        .padding(.horizontal, 16)
                        .padding(.vertical, compactHeight ? 8 : 16)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .background(UchivaColor.playerTint(originalIndex), in: RoundedRectangle(cornerRadius: 22, style: .continuous))
                        .overlay(
                            RoundedRectangle(cornerRadius: 22, style: .continuous)
                                .stroke((isServing || isWinner) ? accent : UchivaColor.border, lineWidth: (isServing || isWinner) ? 3 : 1)
                        )

                        if canScore {
                            Button {
                                scoreTapCount += 1
                                submit(.points, body: .init(playerId: score.id, actionId: GameCommand.id(), modeVersion: game.modeVersion))
                            } label: {
                                tile
                            }
                            .buttonStyle(.plain)
                            .disabled(store.working || awaiting != nil)
                            .accessibilityLabel(localized("game.add_point_a11y \(name) \(score.score)", locale: locale))
                        } else {
                            tile
                        }
                    }
                }
            }

            HStack(spacing: 12) {
                HStack(spacing: 2) {
                    Button {
                        swappedSides.toggle()
                    } label: {
                        Label(localized("game.courtside.swap", locale: locale), systemImage: "arrow.left.arrow.right")
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(UchivaColor.text)
                            .frame(minHeight: 40)
                            .padding(.horizontal, 16)
                    }
                    .buttonStyle(.plain)

                    if canEditHistory, let history = game.history {
                        Rectangle()
                            .fill(UchivaColor.border)
                            .frame(width: 1, height: 20)

                        Button {
                            guard let undoTarget else { return }
                            submit(.undo, body: .init(actionId: GameCommand.id(), targetId: undoTarget.targetId, expectedSequence: history.version, modeVersion: game.modeVersion))
                        } label: {
                            Label(localized("game.undo", locale: locale), systemImage: "arrow.uturn.backward")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(undoTarget == nil ? UchivaColor.mutedText.opacity(0.45) : UchivaColor.text)
                                .frame(minHeight: 40)
                                .padding(.horizontal, 16)
                        }
                        .buttonStyle(.plain)
                        .disabled(undoTarget == nil)

                        Rectangle()
                            .fill(UchivaColor.border)
                            .frame(width: 1, height: 20)

                        Button {
                            guard let redoTarget else { return }
                            submit(.redo, body: .init(actionId: GameCommand.id(), targetId: redoTarget.targetId, expectedSequence: history.version, modeVersion: game.modeVersion))
                        } label: {
                            Label(localized("game.redo", locale: locale), systemImage: "arrow.uturn.forward")
                                .font(.subheadline.weight(.semibold))
                                .foregroundStyle(redoTarget == nil ? UchivaColor.mutedText.opacity(0.45) : UchivaColor.text)
                                .frame(minHeight: 40)
                                .padding(.horizontal, 16)
                        }
                        .buttonStyle(.plain)
                        .disabled(redoTarget == nil)
                    }

                    if scorer, successor == nil, game.status == .finished, game.winnerId != nil,
                       let version = game.historyVersion {
                        if competition.isOpen && (participates || isOperator) {
                            Rectangle()
                                .fill(UchivaColor.border)
                                .frame(width: 1, height: 20)
                            Button {
                                submit(.rematch, body: .init(actionId: GameCommand.id(), expectedHistoryVersion: version))
                            } label: {
                                Text(localized("game.rematch", locale: locale))
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(.white)
                                    .frame(minHeight: 36)
                                    .padding(.horizontal, 16)
                                    .background(UchivaColor.action, in: Capsule())
                            }
                            .buttonStyle(.plain)
                            .padding(.horizontal, 4)
                        }
                        if game.dismissalRevision == nil {
                            Button {
                                store.courtsideLocked = false
                                submit(.dismiss, body: .init(expectedHistoryVersion: version))
                            } label: {
                                Text(localized("game.finish", locale: locale))
                                    .font(.subheadline.weight(.semibold))
                                    .foregroundStyle(UchivaColor.text)
                                    .frame(minHeight: 40)
                                    .padding(.horizontal, 14)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
                .padding(4)
                .uchivaGlassCapsule(interactive: true)

                if horizontalSizeClass == .regular, let undoTarget, live {
                    Text(localized("game.courtside.last_action \(undoTarget.localizedLabel(locale: locale))", locale: locale))
                        .font(.caption.weight(.medium))
                        .foregroundStyle(UchivaColor.mutedText)
                        .lineLimit(1)
                }
            }
            .disabled(store.working || awaiting != nil)
        }
        .padding(14)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(UchivaColor.panel.ignoresSafeArea())
    }

    private func syncLiveActivity() {
        guard !historyOnly, let competition, let game else { return }
        LiveActivityManager.shared.sync(competition: competition, game: game, viewerId: viewer.id)
    }

    private func submit(_ action: GameCommand.Action, body: GameCommand.Body = .init()) {
        Task {
            let command = GameCommand(game: reference, action: action, body: body)
            guard let saved = await store.submit(command) else { return }
            if action == .rematch, saved.rematchOfId == reference.gameId {
                let target = GameReference(competitionId: reference.competitionId, gameId: saved.id)
                openRematch(target)
            } else if action == .scoringMode, saved.scoringMode == .single {
                takeoverNoticeVersion = saved.modeVersion
            } else if action == .dismiss {
                store.courtsideLocked = false
                close()
            }
        }
    }
}

private struct HoldToUnlockPill: View {
    let onUnlock: () -> Void
    @Environment(\.locale) private var locale
    @State private var progress: CGFloat = 0
    @State private var holdTask: Task<Void, Never>?

    var body: some View {
        ZStack(alignment: .leading) {
            GeometryReader { geo in
                Rectangle()
                    .fill(UchivaColor.action.opacity(0.24))
                    .frame(width: geo.size.width * progress)
            }
            Text(localized(progress > 0 ? "game.courtside.keep_holding" : "game.courtside.hold_to_unlock", locale: locale))
                .font(.caption.weight(.semibold))
                .foregroundStyle(UchivaColor.text)
                .padding(.horizontal, 14)
                .padding(.vertical, 8)
                .frame(maxWidth: .infinity)
        }
        .fixedSize(horizontal: true, vertical: true)
        .background(UchivaColor.card)
        .clipShape(Capsule())
        .overlay(Capsule().stroke(UchivaColor.action.opacity(0.55), lineWidth: 1))
        .contentShape(Capsule())
        .gesture(
            DragGesture(minimumDistance: 0)
                .onChanged { _ in
                    guard holdTask == nil else { return }
                    holdTask = Task { @MainActor in
                        let steps = 40
                        for step in 1...steps {
                            try? await Task.sleep(for: .milliseconds(50))
                            if Task.isCancelled { return }
                            progress = CGFloat(step) / CGFloat(steps)
                        }
                        progress = 0
                        holdTask = nil
                        onUnlock()
                    }
                }
                .onEnded { _ in
                    holdTask?.cancel()
                    holdTask = nil
                    progress = 0
                }
        )
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(localized("game.courtside.hold_to_unlock_a11y", locale: locale))
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { onUnlock() }
    }
}

struct RallyPanel: View {
    let players: [(id: String, name: String)]
    let rows: [[String: Int]]?
    let finished: Bool
    let problem: String?
    var embedded = false
    let retry: () -> Void
    @Environment(\.locale) private var locale

    var body: some View {
        let content = VStack(alignment: .leading, spacing: 12) {
            if !embedded {
                Text(localized("game.rally_history", locale: locale))
                    .font(UchivaFont.subheading(16, relativeTo: .headline))
                    .foregroundStyle(UchivaColor.text)
                    .accessibilityAddTraits(.isHeader)
            }
            if let rows, !rows.isEmpty {
                ScoreProgressionChart(players: players, rows: rows, finished: finished)
                DisclosureGroup(localized("game.rally_scores", locale: locale)) {
                    ForEach(Array(rows.enumerated()), id: \.offset) { index, scores in
                        let score = players.map { "\($0.name) \(scores[$0.id] ?? 0)" }.joined(separator: ", ")
                        Text(localized("game.rally_row \(index + 1) \(score)", locale: locale))
                            .font(.callout)
                            .foregroundStyle(UchivaColor.text)
                    }
                }
            } else if rows != nil {
                Text(localized("game.no_rallies_yet", locale: locale)).foregroundStyle(UchivaColor.mutedText)
            } else if problem == nil {
                ProgressView(localized("game.loading_rally_history", locale: locale))
            }
            if let problem {
                Text(problem).font(.callout).foregroundStyle(UchivaColor.mutedText)
                Button(localized("game.retry_history", locale: locale), action: retry)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)

        if embedded {
            content
        } else {
            content
                .padding(14)
                .background(UchivaColor.card, in: RoundedRectangle(cornerRadius: 16, style: .continuous))
                .overlay(
                    RoundedRectangle(cornerRadius: 16, style: .continuous)
                        .stroke(UchivaColor.border, lineWidth: 1)
                )
        }
    }
}

private struct ElapsedGameTime: View {
    let start: String
    let end: String?
    let live: Bool
    @Environment(\.locale) private var locale

    var body: some View {
        if let date = timestamp(start) {
            TimelineView(.periodic(from: .now, by: live ? 1 : 3600)) { context in
                if let stop = live ? context.date : end.flatMap(timestamp) {
                    let seconds = max(0, Int(stop.timeIntervalSince(date)))
                    let clock = seconds >= 3600
                        ? String(format: "%d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)
                        : String(format: "%d:%02d", seconds / 60, seconds % 60)
                    Text("· \(clock)")
                        .font(UchivaFont.timer(16, relativeTo: .callout)).monospacedDigit()
                        .accessibilityLabel(localized("game.elapsed_time_a11y \(clock)", locale: locale))
                }
            }
        }
    }

    private func timestamp(_ value: String) -> Date? {
        (try? Date(value, strategy: .iso8601.time(includingFractionalSeconds: true))) ??
        (try? Date(value, strategy: .iso8601))
    }
}
