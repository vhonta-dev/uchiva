package dev.vhonta.uchiva.wear.ui

import androidx.activity.BackEventCompat
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.BasicSwipeToDismissBox
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.ScalingLazyListState
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.foundation.pager.PagerState
import androidx.wear.compose.foundation.pager.VerticalPager
import androidx.wear.compose.foundation.pager.rememberPagerState
import androidx.wear.compose.material3.AnimatedPage
import androidx.wear.compose.material3.Button
import androidx.wear.compose.material3.ButtonDefaults
import androidx.wear.compose.material3.EdgeButton
import androidx.wear.compose.material3.EdgeButtonSize
import androidx.wear.compose.material3.ListHeader
import androidx.wear.compose.material3.MaterialTheme
import androidx.wear.compose.material3.PagerScaffoldDefaults
import androidx.wear.compose.material3.ScrollIndicator
import androidx.wear.compose.material3.Text
import androidx.wear.compose.material3.TimeText
import androidx.wear.compose.material3.VerticalPageIndicator
import dev.vhonta.uchiva.shared.i18n.AppLanguage
import dev.vhonta.uchiva.shared.scoreboard.GameRules
import dev.vhonta.uchiva.shared.scoreboard.ScoringMode
import dev.vhonta.uchiva.shared.scoreboard.ServeTurn
import dev.vhonta.uchiva.shared.scoreboard.WatchActiveGame
import dev.vhonta.uchiva.shared.scoreboard.WatchCommandKind
import dev.vhonta.uchiva.shared.scoreboard.WatchCompetitionSetup
import dev.vhonta.uchiva.shared.scoreboard.WatchCorrection
import dev.vhonta.uchiva.shared.scoreboard.WatchCorrectionKind
import dev.vhonta.uchiva.shared.scoreboard.WatchGame
import dev.vhonta.uchiva.shared.scoreboard.WatchOpponentOption
import dev.vhonta.uchiva.shared.scoreboard.WatchPlayer
import dev.vhonta.uchiva.shared.scoreboard.WatchSnapshot
import dev.vhonta.uchiva.shared.theme.UchivaTokens
import dev.vhonta.uchiva.wear.R
import dev.vhonta.uchiva.wear.ui.i18n.LocalWatchLanguageStore
import dev.vhonta.uchiva.wear.ui.i18n.WatchLanguageStore
import dev.vhonta.uchiva.wear.ui.i18n.asString
import dev.vhonta.uchiva.wear.ui.theme.WatchBarlowCondensed
import dev.vhonta.uchiva.wear.ui.theme.WatchPlusJakartaSans
import kotlinx.coroutines.delay

// A stray swipe up must not leave later taps on Undo or Finish.
private const val MANAGEMENT_RETURN_MILLIS = 8_000L
private val ScoreInk = Color(UchivaTokens.Dark.text)
private val MutedInk = Color(UchivaTokens.Dark.mutedText)
private val ServeRose = Color(UchivaTokens.rose)
private val ServeCranberry = Color(UchivaTokens.Dark.servingRow)
private val ServeCobalt = Color(UchivaTokens.Dark.servingOpponent)
private val OpponentArcBlue = Color(UchivaTokens.Dark.chartSecond)
private val IdleNavy = Color(0xFF111C32)
private val WatchCanvas = Color(0xFF060A14)
private val MatchPointGold = Color(UchivaTokens.Dark.liveText)
private val LinkedGreen = Color(0xFF34D399)
private val LinkedGreenInk = Color(0xFF6EE7B7)

@Composable
internal fun WatchScoreboard(state: WatchScoreboardState) {
    val rosterCompetitionId = state.rosterCompetitionId
    val game = state.selected
    val activity = LocalActivity.current
    if (rosterCompetitionId != null) {
        key(rosterCompetitionId) {
            SwipeBack(enabled = !state.startingMatch, onBack = state::closeRoster) {
                BackHandler(enabled = !state.startingMatch) { state.closeRoster() }
                PartyRosterDeck(rosterCompetitionId, state)
            }
        }
        return
    }
    key(game) {
        if (game == null) {
            SwipeBack(enabled = true, onBack = { activity?.finish() }) { WatchGameOffers(state) }
        } else {
            WatchGamePages(game, state)
        }
    }
}

@Composable
private fun SwipeBack(enabled: Boolean, onBack: () -> Unit, content: @Composable () -> Unit) {
    BasicSwipeToDismissBox(onDismissed = onBack, userSwipeEnabled = enabled) { isBackground ->
        if (!isBackground) content()
    }
}

@Composable
private fun WatchGameOffers(state: WatchScoreboardState) {
    val languageStore = LocalWatchLanguageStore.current
    var choosingLanguage by remember { mutableStateOf(false) }
    if (choosingLanguage && languageStore != null) {
        SwipeBack(enabled = true, onBack = { choosingLanguage = false }) {
            BackHandler { choosingLanguage = false }
            LanguageSelection(languageStore) { choosingLanguage = false }
        }
        return
    }
    val connection = state.connection?.asString()
    val created = state.created
    val activeGames = state.activeGames
    val openCompetitions = state.openCompetitions
    val pending = state.pendingGame
    val invitation = state.invitation
    val listState = rememberScalingLazyListState(initialCenterItemIndex = 0)
    val primaryActive = activeGames?.firstOrNull().takeIf { connection == null }
    val primaryCompetition = openCompetitions.firstOrNull().takeIf { connection == null && primaryActive == null }
    val hasActiveItems = primaryActive != null ||
        primaryCompetition != null ||
        (connection == null && (created != null || pending != null)) ||
        (activeGames == null && invitation != null && (connection == null || invitation.game == null))

    Box(
        Modifier
            .fillMaxSize()
            .background(
                Brush.radialGradient(
                    colors = listOf(
                        Color(UchivaTokens.Dark.action).copy(alpha = if (hasActiveItems) 0.34f else 0.28f),
                        Color(0xFF0C162B),
                        WatchCanvas,
                    ),
                    center = Offset(0.5f, 0.25f),
                ),
            ),
    ) {
        WatchList(
            listState,
            contentPadding = PaddingValues(
                start = 18.dp,
                end = 18.dp,
                top = if (primaryCompetition != null) 26.dp else if (hasActiveItems) 28.dp else 22.dp,
                bottom = if (primaryActive != null || primaryCompetition != null) 58.dp else 44.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (!hasActiveItems) {
                item {
                    CourtsideReadyHero(connection = connection)
                }
            } else if (primaryCompetition != null) {
                item {
                    CompetitionHubHero(primaryCompetition)
                }
                if (openCompetitions.size > 1) {
                    openCompetitions.drop(1).forEach { other ->
                        item {
                            ScoreButton(
                                label = other.competitionName,
                                enabled = !state.busy,
                                detail = stringResource(R.string.hub_free_count, other.availableCount),
                            ) { state.openRoster(other.competitionId) }
                        }
                    }
                }
            } else {
                item {
                    ListHeader {
                        Text(
                            stringResource(R.string.app_name),
                            fontFamily = WatchPlusJakartaSans,
                            fontWeight = FontWeight.Bold,
                            style = MaterialTheme.typography.titleMedium,
                        )
                    }
                }
            }
            if (connection != null && hasActiveItems) item { StatusText(connection) }
            if (connection == null && activeGames != null && activeGames.isNotEmpty()) {
                activeGames.forEachIndexed { index, active ->
                    item {
                        Box(
                            Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(18.dp))
                                .background(Color(0xFF121E36).copy(alpha = 0.92f))
                                .border(
                                    1.dp,
                                    if (index == 0) ServeRose.copy(alpha = 0.5f) else ScoreInk.copy(alpha = 0.14f),
                                    RoundedCornerShape(18.dp),
                                )
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                        ) {
                            Column(
                                Modifier.fillMaxWidth(),
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                                ) {
                                    Box(Modifier.size(5.5.dp).background(MatchPointGold, CircleShape))
                                    Text(
                                        stringResource(if (active.isOperator) R.string.badge_operating else R.string.badge_live_match),
                                        color = if (active.isOperator) ServeRose else MatchPointGold,
                                        fontSize = 9.5.sp,
                                        fontWeight = FontWeight.ExtraBold,
                                        letterSpacing = 0.5.sp,
                                    )
                                }
                                Text(
                                    active.localizedTitle(),
                                    color = ScoreInk,
                                    fontFamily = WatchPlusJakartaSans,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 15.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    active.competitionName,
                                    color = MutedInk,
                                    fontSize = 11.sp,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    "${active.firstScore} – ${active.secondScore}",
                                    color = ScoreInk,
                                    fontFamily = WatchBarlowCondensed,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 44.sp,
                                    lineHeight = 46.sp,
                                    style = MaterialTheme.typography.displayMedium.copy(fontFeatureSettings = "tnum"),
                                )
                                if (index > 0) {
                                    Spacer(Modifier.height(4.dp))
                                    ScoreButton(stringResource(R.string.action_resume), enabled = !state.busy, prominent = true) {
                                        state.select(active.game)
                                    }
                                }
                            }
                        }
                    }
                    if (invitation?.game == active.game) {
                        item { ScoreButton(stringResource(R.string.action_open_on_phone), enabled = !state.busy) { state.openOnPhone(invitation) } }
                    }
                }
            } else if (created != null && connection == null) {
                item { StatusText(stringResource(R.string.status_game_you_started), color = MutedInk) }
                item { ScoreButton(stringResource(R.string.action_view_game), enabled = !state.busy, prominent = true) { state.select(created) } }
            }
            if (activeGames == null && invitation != null && (connection == null || invitation.game == null)) {
                item {
                    StatusText(
                        invitation.name?.let { stringResource(R.string.status_invitation_to, it) }
                            ?: stringResource(R.string.status_game_invitation),
                    )
                }
                if (invitation.game != null && connection == null) {
                    item { ScoreButton(stringResource(R.string.action_view_game), enabled = !state.busy, prominent = true) { state.select(invitation.game) } }
                }
                item { ScoreButton(stringResource(R.string.action_open_on_phone), enabled = !state.busy) { state.openOnPhone(invitation) } }
            }
            if (connection == null && pending != null && pending != created && pending != invitation?.game &&
                activeGames?.none { it.game == pending } != false
            ) {
                item { ScoreButton(stringResource(R.string.action_resume_score_change), enabled = !state.busy) { state.select(pending) } }
            }
            state.feedback?.let { feedback -> item { StatusText(feedback.asString()) } }
            item {
                if (!hasActiveItems) {
                    Spacer(Modifier.height(10.dp))
                }
                ScoreButton(
                    stringResource(R.string.action_victory_haptics),
                    enabled = true,
                    detail = stringResource(if (state.victoryHaptics) R.string.state_on else R.string.state_off),
                    onClick = state::toggleVictoryHaptics,
                )
            }
            if (languageStore != null) {
                item {
                    val effective = languageStore.effectiveLanguage
                    ScoreButton(
                        stringResource(R.string.language_picker_title),
                        enabled = true,
                        detail = "${effective.flag} ${effective.nativeName}",
                        onClick = { choosingLanguage = true },
                    )
                }
            }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
        if (primaryActive != null || primaryCompetition != null) {
            Box(
                Modifier
                    .align(Alignment.BottomCenter)
                    .fillMaxWidth()
                    .height(64.dp)
                    .background(
                        Brush.verticalGradient(
                            colors = listOf(Color.Transparent, WatchCanvas.copy(alpha = 0.86f), WatchCanvas),
                        ),
                    ),
            )
        }
        if (primaryActive != null) {
            EdgeButton(
                onClick = { state.select(primaryActive.game) },
                enabled = !state.busy,
                buttonSize = EdgeButtonSize.ExtraSmall,
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(UchivaTokens.Dark.action),
                    contentColor = Color(UchivaTokens.Dark.actionText),
                ),
                modifier = Modifier.align(Alignment.BottomCenter),
            ) {
                Text(stringResource(R.string.action_resume), fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
            }
        } else if (primaryCompetition != null) {
            EdgeButton(
                onClick = { state.openRoster(primaryCompetition.competitionId) },
                enabled = !state.busy,
                buttonSize = EdgeButtonSize.ExtraSmall,
                colors = ButtonDefaults.buttonColors(
                    containerColor = Color(UchivaTokens.Dark.action),
                    contentColor = Color(UchivaTokens.Dark.actionText),
                ),
                modifier = Modifier.align(Alignment.BottomCenter),
            ) {
                Text(stringResource(R.string.action_pick_player), fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
            }
        }
    }
}

private val RosterAvatarPalette = listOf(
    Color(0xFF2B4A82),
    Color(0xFF7A2540),
    Color(0xFF234A3C),
    Color(0xFF453166),
    Color(0xFF39465C),
)

@Composable
private fun CompetitionHubHero(competition: WatchCompetitionSetup) {
    Column(
        Modifier.fillMaxWidth().padding(top = 2.dp, bottom = 22.dp, start = 4.dp, end = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Text(
                stringResource(R.string.badge_open_competition),
                color = MatchPointGold,
                fontSize = 8.5.sp,
                fontWeight = FontWeight.ExtraBold,
                letterSpacing = 0.4.sp,
                maxLines = 1,
            )
            Box(
                Modifier
                    .background(LinkedGreen.copy(alpha = 0.18f), CircleShape)
                    .padding(horizontal = 5.dp, vertical = 1.dp),
            ) {
                Text(
                    stringResource(R.string.hub_free_count, competition.availableCount),
                    color = LinkedGreenInk,
                    fontSize = 8.5.sp,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                )
            }
        }
        Text(
            competition.competitionName,
            color = ScoreInk,
            fontFamily = WatchPlusJakartaSans,
            fontWeight = FontWeight.Bold,
            fontSize = 15.sp,
            lineHeight = 17.sp,
            textAlign = TextAlign.Center,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Row(
            Modifier.padding(top = 2.dp),
            horizontalArrangement = Arrangement.spacedBy((-5).dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            competition.opponents.take(3).forEachIndexed { index, opponent ->
                Box(
                    Modifier
                        .size(21.dp)
                        .clip(CircleShape)
                        .background(RosterAvatarPalette[index % RosterAvatarPalette.size])
                        .border(1.5.dp, Color(0xFF0C1528), CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(opponent.initials, color = ScoreInk, fontSize = 8.sp, fontWeight = FontWeight.ExtraBold)
                }
            }
            if (competition.opponents.size > 3) {
                Box(
                    Modifier
                        .size(21.dp)
                        .clip(CircleShape)
                        .background(RosterAvatarPalette[3])
                        .border(1.5.dp, Color(0xFF0C1528), CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("+${competition.opponents.size - 3}", color = ScoreInk, fontSize = 8.sp, fontWeight = FontWeight.ExtraBold)
                }
            }
        }
        val statusLine = competition.leader?.takeIf { it.wins > 0 }?.let {
            stringResource(R.string.hub_leader_wins, it.name, it.wins)
        } ?: stringResource(R.string.hub_phone_linked)
        Text(
            statusLine,
            color = MutedInk,
            fontSize = 10.sp,
            textAlign = TextAlign.Center,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

@Composable
private fun PartyRosterDeck(competitionId: String, state: WatchScoreboardState) {
    val competition = state.competitionSetup(competitionId)
    var target by remember(competitionId, competition?.defaultTarget) {
        mutableIntStateOf(if (competition?.defaultTarget == 21) 21 else 11)
    }
    var autoTwoWatch by remember(competitionId) { mutableStateOf(true) }
    val listState = rememberScalingLazyListState(initialCenterItemIndex = 0)

    Box(
        Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF101D35), WatchCanvas),
                ),
            ),
    ) {
        WatchList(
            listState,
            // Generous >= 20% top/bottom padding ensures top rules pill and last card scroll to the wide equator.
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 42.dp, bottom = 58.dp),
            verticalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            if (competition != null) {
                item {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clip(CircleShape)
                            .background(Color(0xFF101B31))
                            .border(1.dp, ScoreInk.copy(alpha = 0.12f), CircleShape)
                            .padding(4.dp),
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Box(
                            Modifier
                                .weight(1f)
                                .clip(CircleShape)
                                .background(Color(0xFF1C2E50))
                                .clickable { target = if (target == 11) 21 else 11 }
                                .padding(vertical = 6.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(stringResource(R.string.setup_to_target, target), color = ScoreInk, fontSize = 10.5.sp, fontWeight = FontWeight.Bold)
                        }
                        Box(
                            Modifier
                                .weight(1f)
                                .clip(CircleShape)
                                .background(Color(0xFF1C2E50))
                                .clickable { autoTwoWatch = !autoTwoWatch }
                                .padding(vertical = 6.dp),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                stringResource(if (autoTwoWatch) R.string.setup_auto_two_watch else R.string.setup_one_scorer_short),
                                color = ScoreInk,
                                fontSize = 10.5.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                            )
                        }
                    }
                }
                if (state.startingMatch) {
                    item { StatusText(stringResource(R.string.setup_starting_match), color = MutedInk) }
                }
                state.feedback?.let { feedback ->
                    item { StatusText(feedback.asString(), color = MatchPointGold) }
                }
                competition.opponents.forEachIndexed { index, opponent ->
                    item {
                        RosterOpponentCard(
                            opponent = opponent,
                            isLastOpponent = opponent.id == competition.lastOpponentId,
                            autoTwoWatch = autoTwoWatch,
                            avatarColor = RosterAvatarPalette[index % RosterAvatarPalette.size],
                            enabled = !opponent.inActiveGame && !state.startingMatch,
                        ) {
                            state.startMatch(competition.competitionId, opponent, target, autoTwoWatch)
                        }
                    }
                }
            } else if (state.loadingSetup) {
                item { StatusText(stringResource(R.string.setup_loading_roster)) }
            } else {
                item { StatusText(stringResource(R.string.setup_competition_unavailable), color = MutedInk) }
            }
            item {
                ScoreButton(stringResource(R.string.action_back), enabled = !state.startingMatch, onClick = state::closeRoster)
            }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
    }
}

@Composable
private fun RosterOpponentCard(
    opponent: WatchOpponentOption,
    isLastOpponent: Boolean,
    autoTwoWatch: Boolean,
    avatarColor: Color,
    enabled: Boolean,
    onClick: () -> Unit,
) {
    val subtitle = stringResource(
        when {
            opponent.inActiveGame -> R.string.setup_playing_now
            isLastOpponent -> R.string.setup_last_opponent
            autoTwoWatch && opponent.twoWatchEligible -> R.string.setup_watch_ready
            else -> R.string.setup_one_scorer
        },
    )
    Row(
        Modifier
            .fillMaxWidth()
            .alpha(if (opponent.inActiveGame) 0.48f else 1f)
            .clip(RoundedCornerShape(22.dp))
            .background(if (opponent.inActiveGame) Color(0xFF0E182B) else Color(0xFF14223D))
            .border(1.dp, ScoreInk.copy(alpha = if (opponent.inActiveGame) 0.06f else 0.12f), RoundedCornerShape(22.dp))
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            Modifier.size(26.dp).clip(CircleShape).background(avatarColor),
            contentAlignment = Alignment.Center,
        ) {
            Text(opponent.initials, color = ScoreInk, fontSize = 10.sp, fontWeight = FontWeight.ExtraBold)
        }
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(
                    opponent.name,
                    color = ScoreInk,
                    fontFamily = WatchPlusJakartaSans,
                    fontWeight = FontWeight.Bold,
                    fontSize = 12.5.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                if (opponent.isGuest) {
                    Text(
                        stringResource(R.string.role_guest),
                        color = MutedInk,
                        fontSize = 8.5.sp,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier
                            .background(MutedInk.copy(alpha = 0.16f), CircleShape)
                            .padding(horizontal = 4.dp, vertical = 1.dp),
                    )
                }
            }
            Text(
                subtitle,
                color = MutedInk,
                fontSize = 9.5.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(
                stringResource(R.string.setup_wins_short, opponent.wins),
                color = ScoreInk,
                fontFamily = WatchBarlowCondensed,
                fontWeight = FontWeight.Bold,
                fontSize = 15.sp,
                style = MaterialTheme.typography.labelMedium.copy(fontFeatureSettings = "tnum"),
            )
            if (opponent.inActiveGame) {
                Text(
                    stringResource(R.string.badge_live),
                    color = MatchPointGold,
                    fontSize = 8.5.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier
                        .background(MatchPointGold.copy(alpha = 0.16f), CircleShape)
                        .padding(horizontal = 5.dp, vertical = 1.dp),
                )
            } else if (opponent.twoWatchEligible) {
                Text(
                    stringResource(R.string.badge_two_watch_short),
                    color = LinkedGreenInk,
                    fontSize = 8.5.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier
                        .background(LinkedGreen.copy(alpha = 0.18f), CircleShape)
                        .padding(horizontal = 5.dp, vertical = 1.dp),
                )
            }
        }
    }
}

@Composable
private fun CourtsideReadyHero(connection: String?) {
    val pulse = rememberInfiniteTransition(label = "readyRing")
    val ringScale by pulse.animateFloat(
        initialValue = 1.0f,
        targetValue = 1.10f,
        animationSpec = infiniteRepeatable(
            animation = tween(2_600, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "ringScale",
    )
    val ringAlpha by pulse.animateFloat(
        initialValue = 0.42f,
        targetValue = 0.85f,
        animationSpec = infiniteRepeatable(
            animation = tween(2_600, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "ringAlpha",
    )
    val linked = connection == null
    val statusDot = if (linked) LinkedGreen else MatchPointGold
    val statusInk = if (linked) LinkedGreenInk else MatchPointGold

    Column(
        Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
            Box(
                Modifier
                    .fillMaxSize()
                    .graphicsLayer {
                        scaleX = ringScale
                        scaleY = ringScale
                    }
                    .background(Color(UchivaTokens.Dark.action).copy(alpha = 0.14f), CircleShape)
                    .border(2.dp, ServeRose.copy(alpha = ringAlpha), CircleShape),
            )
            Image(
                painter = painterResource(R.drawable.uchiva_launcher_foreground),
                contentDescription = stringResource(R.string.app_name),
                modifier = Modifier.size(46.dp),
            )
        }
        Text(
            stringResource(R.string.hub_ready_title),
            color = ScoreInk,
            fontFamily = WatchPlusJakartaSans,
            fontWeight = FontWeight.Bold,
            fontSize = 16.sp,
            textAlign = TextAlign.Center,
        )
        Text(
            stringResource(R.string.hub_ready_subtitle),
            color = MutedInk,
            fontSize = 11.5.sp,
            textAlign = TextAlign.Center,
        )
        Row(
            Modifier
                .padding(top = 4.dp)
                .background(statusDot.copy(alpha = 0.15f), RoundedCornerShape(14.dp))
                .border(1.dp, statusDot.copy(alpha = 0.40f), RoundedCornerShape(14.dp))
                .padding(horizontal = 10.dp, vertical = 5.dp)
                .semantics { liveRegion = LiveRegionMode.Polite },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Box(Modifier.size(5.5.dp).background(statusDot, CircleShape))
            Text(
                connection ?: stringResource(R.string.hub_phone_linked),
                color = statusInk,
                fontSize = 10.5.sp,
                fontWeight = FontWeight.SemiBold,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun WatchGamePages(game: WatchGame, state: WatchScoreboardState) {
    val languageStore = LocalWatchLanguageStore.current
    val pagerState = rememberPagerState(pageCount = { 2 })
    val managementListState = rememberScalingLazyListState()
    val snapshot = state.snapshot
    val live = state.liveGame == game
    val onPoints = pagerState.currentPage == 0
    var managementInput by remember { mutableIntStateOf(0) }
    var choosingGesture by remember { mutableStateOf(false) }
    var choosingLanguage by remember { mutableStateOf(false) }
    var confirmingAbandon by remember { mutableStateOf(false) }
    val choosingAction = choosingGesture || choosingLanguage || confirmingAbandon
    val closeActions = {
        choosingGesture = false
        choosingLanguage = false
        confirmingAbandon = false
        managementInput++
        Unit
    }

    LiveBackHandler(live && onPoints, state::showOffers)
    BackHandler(enabled = !(live && onPoints)) {
        if (choosingAction) closeActions() else state.showOffers()
    }
    LaunchedEffect(live, pagerState.currentPage, managementInput, choosingAction, managementListState.isScrollInProgress) {
        if (live && pagerState.currentPage == 1 && !choosingAction && !managementListState.isScrollInProgress) {
            delay(MANAGEMENT_RETURN_MILLIS)
            pagerState.animateScrollToPage(0)
        }
    }

    SwipeBack(enabled = !(live && onPoints) && !choosingAction, onBack = state::showOffers) {
        Box(modifier = Modifier.fillMaxSize()) {
            VerticalPager(
                state = pagerState,
                userScrollEnabled = !choosingAction,
                flingBehavior = PagerScaffoldDefaults.snapWithSpringFlingBehavior(state = pagerState),
            ) { page ->
                AnimatedPage(pageIndex = page, pagerState = pagerState) {
                    if (page == 0) {
                        if (snapshot == null) {
                            Column(
                                Modifier.fillMaxSize().padding(horizontal = 32.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterVertically),
                                horizontalAlignment = Alignment.CenterHorizontally,
                            ) {
                                StatusText(state.connection?.asString() ?: stringResource(R.string.status_loading_game))
                                ScoreButton(stringResource(R.string.action_games), enabled = !state.busy, onClick = state::showOffers)
                            }
                        } else if (snapshot.result != null) {
                            FinalScore(state, snapshot)
                        } else {
                            PointsPage(state, pagerState)
                        }
                    } else {
                        Box(
                            Modifier.pointerInput(Unit) {
                                awaitPointerEventScope {
                                    while (true) {
                                        awaitPointerEvent(PointerEventPass.Initial)
                                        managementInput++
                                    }
                                }
                            },
                        ) {
                            when {
                                choosingGesture -> GestureSelection(state, closeActions)
                                choosingLanguage && languageStore != null -> LanguageSelection(languageStore, closeActions)
                                confirmingAbandon -> AbandonConfirmation(state, snapshot, closeActions)
                                else -> ManagementPage(
                                    game,
                                    snapshot,
                                    state,
                                    managementListState,
                                    chooseGesture = { choosingGesture = true },
                                    chooseLanguage = { choosingLanguage = true },
                                    confirmAbandon = { confirmingAbandon = true },
                                )
                            }
                        }
                    }
                }
            }
            // Only show page dots while actively scrolling or on page 1 so they never overlap the live bezel arc
            val showPageIndicator = !choosingAction && (
                pagerState.isScrollInProgress ||
                    (pagerState.currentPage != 0 && !managementListState.isScrollInProgress)
                )
            if (showPageIndicator) {
                VerticalPageIndicator(pagerState = pagerState, modifier = Modifier.align(Alignment.CenterEnd))
            }
        }
    }
}

@Composable
private fun LiveBackHandler(enabled: Boolean, onBack: () -> Unit) {
    PredictiveBackHandler(enabled = enabled) { progress ->
        var edge = BackEventCompat.EDGE_NONE
        progress.collect { event -> edge = event.swipeEdge }
        if (edge == BackEventCompat.EDGE_NONE) onBack()
    }
}

@Composable
private fun FinalScore(state: WatchScoreboardState, snapshot: WatchSnapshot) {
    val players = state.displayedPlayers(snapshot)
    val scores = players.map { it.score.toString() }
    val confirmedWin = snapshot.confirmedWearerWin && !state.ambient
    var stamped by remember(snapshot.game, state.victoryVisible) { mutableStateOf(!state.victoryVisible) }
    LaunchedEffect(snapshot.game, state.victoryVisible) {
        if (state.victoryVisible && confirmedWin) {
            stamped = false
            delay(30)
            stamped = true
        }
    }
    val scoreScale by animateFloatAsState(
        targetValue = if (stamped || !confirmedWin) 1f else 0.78f,
        animationSpec = spring(
            dampingRatio = Spring.DampingRatioMediumBouncy,
            stiffness = Spring.StiffnessMediumLow,
        ),
        label = "victoryScoreStamp",
    )

    val otherGames = state.activeGames.orEmpty().filter { it.game != snapshot.game }
    val competitionSetup = state.competitionSetup(snapshot.game.competitionId)
    val canSwitchOpponent = !snapshot.isOperator && otherGames.isEmpty() &&
        ((competitionSetup?.opponents?.size ?: 0) > 1 || competitionSetup == null)
    val showRematchPrimary = otherGames.isEmpty() && (snapshot.canRematch || state.rematchPending)

    val dualActions = showRematchPrimary && canSwitchOpponent

    Box(
        Modifier
            .fillMaxSize()
            .clip(CircleShape)
            .background(WatchCanvas)
            .victoryAura(confirmedWin = confirmedWin, animate = state.victoryVisible),
    ) {
        if (!state.ambient) {
            TimeText(modifier = Modifier.align(Alignment.TopCenter))
        }
        Column(
            Modifier.fillMaxSize(),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Column(
                Modifier
                    .weight(1f)
                    .fillMaxWidth(0.76f)
                    .padding(top = 24.dp, bottom = 2.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.Center,
            ) {
                Text(
                    snapshot.localizedResult(),
                    color = if (snapshot.confirmedWearerWin) Color(0xFFFFD1DA) else ScoreInk,
                    textAlign = TextAlign.Center,
                    fontFamily = WatchPlusJakartaSans,
                    fontWeight = FontWeight.Bold,
                    style = MaterialTheme.typography.titleMedium.copy(fontSize = 13.sp, lineHeight = 15.sp),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    scores.joinToString(" – "),
                    color = ScoreInk,
                    maxLines = 1,
                    fontFamily = WatchBarlowCondensed,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.graphicsLayer {
                        scaleX = scoreScale
                        scaleY = scoreScale
                    },
                    style = MaterialTheme.typography.displayLarge.copy(
                        fontSize = when {
                            !scores.all { it.length <= 2 } -> 34.sp
                            dualActions -> 40.sp
                            else -> 46.sp
                        },
                        lineHeight = when {
                            !scores.all { it.length <= 2 } -> 34.sp
                            dualActions -> 38.sp
                            else -> 44.sp
                        },
                        letterSpacing = 0.sp,
                        fontFeatureSettings = "tnum",
                    ),
                )
                Text(
                    players.joinToString(" · ") { it.name },
                    color = MutedInk,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    fontFamily = WatchPlusJakartaSans,
                    fontWeight = FontWeight.SemiBold,
                    fontSize = 10.5.sp,
                    lineHeight = 12.sp,
                )
                if (otherGames.size == 1) {
                    Spacer(Modifier.height(5.dp))
                    ScoreButton(stringResource(R.string.action_resume_game), enabled = !state.busy && state.connection == null, prominent = true) {
                        state.select(otherGames.single().game)
                    }
                } else if (showRematchPrimary) {
                    RematchButton(
                        pending = state.rematchPending,
                        enabled = state.canWrite && snapshot.canRematch,
                        compact = dualActions,
                    ) { state.rematch(snapshot) }
                }
            }
            // Concentric bottom EdgeButton keeps the lower action curved safely inside the round bezel with zero overlap.
            if (otherGames.size > 1) {
                EdgeButton(
                    onClick = state::showOffers,
                    enabled = !state.busy,
                    buttonSize = EdgeButtonSize.ExtraSmall,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(UchivaTokens.Dark.action),
                        contentColor = ScoreInk,
                    ),
                ) {
                    Text(stringResource(R.string.action_games), fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
                }
            } else if (canSwitchOpponent) {
                val freeCount = competitionSetup?.availableCount
                EdgeButton(
                    onClick = { state.openRoster(snapshot.game.competitionId) },
                    enabled = !state.busy && state.connection == null,
                    buttonSize = EdgeButtonSize.ExtraSmall,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (showRematchPrimary) Color(UchivaTokens.Dark.watchContainer) else Color(UchivaTokens.Dark.action),
                        contentColor = ScoreInk,
                    ),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                    ) {
                        Text(stringResource(R.string.action_next), fontWeight = FontWeight.Bold, fontSize = 11.5.sp, maxLines = 1, softWrap = false)
                        if (freeCount != null && freeCount > 0) {
                            Text(
                                stringResource(R.string.hub_free_count, freeCount),
                                color = LinkedGreenInk,
                                fontSize = 8.5.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                softWrap = false,
                                modifier = Modifier
                                    .background(LinkedGreen.copy(alpha = 0.20f), CircleShape)
                                    .padding(horizontal = 5.dp, vertical = 1.dp),
                            )
                        }
                    }
                }
            } else if (!showRematchPrimary && otherGames.isEmpty()) {
                EdgeButton(
                    onClick = state::showOffers,
                    enabled = !state.busy,
                    buttonSize = EdgeButtonSize.ExtraSmall,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(UchivaTokens.Dark.watchContainer),
                        contentColor = ScoreInk,
                    ),
                ) {
                    Text(stringResource(R.string.action_games), fontSize = 12.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
                }
            }
        }
    }
}

@Composable
private fun RematchButton(pending: Boolean, enabled: Boolean, compact: Boolean = false, onClick: () -> Unit) {
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier
            .padding(top = if (compact) 4.dp else 8.dp)
            .then(if (compact) Modifier.height(32.dp) else Modifier)
            .widthIn(min = if (compact) 104.dp else 112.dp)
            .border(1.dp, ServeRose.copy(alpha = if (enabled) 0.55f else 0.22f), CircleShape),
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = Color(UchivaTokens.Dark.action),
            contentColor = ScoreInk,
            disabledContainerColor = ServeCranberry.copy(alpha = 0.35f),
            disabledContentColor = ScoreInk.copy(alpha = 0.64f),
        ),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = if (compact) 0.dp else 5.dp),
    ) {
        Row(
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (!pending) {
                Canvas(Modifier.size(14.dp)) {
                    val stroke = 1.5.dp.toPx()
                    val color = ScoreInk.copy(alpha = if (enabled) 1f else 0.62f)
                    drawArc(
                        color,
                        startAngle = 8f,
                        sweepAngle = 300f,
                        useCenter = false,
                        topLeft = Offset(size.width * 0.14f, size.height * 0.14f),
                        size = Size(size.width * 0.72f, size.height * 0.72f),
                        style = Stroke(stroke, cap = StrokeCap.Round),
                    )
                    val arrow = Path().apply {
                        moveTo(size.width * 0.50f, size.height * 0.21f)
                        lineTo(size.width * 0.74f, size.height * 0.21f)
                        lineTo(size.width * 0.74f, size.height * 0.45f)
                    }
                    drawPath(arrow, color, style = Stroke(stroke, cap = StrokeCap.Round, join = StrokeJoin.Round))
                }
            }
            Text(
                stringResource(if (pending) R.string.action_rematch_pending else R.string.action_rematch),
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

/**
 * Option A — Left/Right Split Court with Dual-Arc Bezel Gauge:
 * - Left half = wearer (flat matte cranberry when serving) directly paired with the left cranberry arc.
 * - Right half = opponent (flat matte cobalt when serving) directly paired with the right cobalt arc.
 * - Giant 64sp Barlow Condensed scores sit right across the widest equator of the circular screen.
 */
@Composable
private fun PointsPage(state: WatchScoreboardState, pagerState: PagerState) {
    val snapshot = state.displayed ?: return
    val players = state.displayedPlayers(snapshot)
    if (players.size < 2) return
    val wearer = players[0]
    val opponent = players[1]
    val target = snapshot.target ?: 11
    val starter = players.find { it.id == snapshot.firstServerId }
    val nextServerId = if (starter != null && snapshot.target != null) {
        when (GameRules.nextServerIsFirst(wearer.score, opponent.score, target)) {
            true -> starter.id
            false -> players.first { it.id != starter.id }.id
            null -> null
        }
    } else null
    val serveTurn = GameRules.serveTurn(wearer.score, opponent.score, target)
    val matchPoint = GameRules.isMatchPoint(wearer.score, opponent.score, target)
    val wearerServes = nextServerId == wearer.id
    val opponentServes = nextServerId == opponent.id
    val ambient = state.ambient

    val scoring = Modifier.scoringSurface(
        enabled = snapshot.canScore,
        operatorMode = snapshot.isOperator,
        gate = {
            state.scoringGate().copy(
                settling = pagerState.isScrollInProgress || pagerState.currentPageOffsetFraction != 0f,
            )
        },
        pagerMoved = { pagerState.isScrollInProgress || pagerState.currentPage != 0 },
    ) { outcome ->
        when (outcome) {
            GestureOutcome.Tap -> state.scoreGesture(swipe = false)
            GestureOutcome.TapLeft -> state.recordOperatorSlot(left = true)
            GestureOutcome.TapRight -> state.recordOperatorSlot(left = false)
            GestureOutcome.Swipe -> state.scoreGesture(swipe = true)
            GestureOutcome.Hold -> state.undoLatest(hold = true)
            GestureOutcome.Ignored -> Unit
        }
    }

    val a11yPointWearer = stringResource(R.string.a11y_point_for, wearer.name)
    val a11yPointOpponent = stringResource(R.string.a11y_point_for, opponent.name)
    val a11yScoreMyPoint = stringResource(R.string.a11y_score_my_point)

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        BoxWithConstraints(
            Modifier
                .fillMaxSize()
                .clip(CircleShape)
                .background(if (ambient) Color.Black else WatchCanvas)
                .then(scoring)
                .semantics {
                    if (snapshot.isOperator && state.canRecord && !ambient) {
                        customActions = listOf(
                            CustomAccessibilityAction(a11yPointWearer) { state.recordOperatorSlot(left = true) },
                            CustomAccessibilityAction(a11yPointOpponent) { state.recordOperatorSlot(left = false) },
                        )
                    } else if (snapshot.scoringMode == ScoringMode.TwoWatch && state.canRecord && !ambient) {
                        customActions = listOf(CustomAccessibilityAction(a11yScoreMyPoint) { state.record(ScoringSide.Wearer) })
                    }
                },
        ) {
            val compact = maxHeight < 190.dp
            val wideScore = players.any { it.score >= 100 }
            val wearerProgress = (wearer.score.toFloat() / target.coerceAtLeast(1)).coerceIn(0f, 1f)
            val opponentProgress = (opponent.score.toFloat() / target.coerceAtLeast(1)).coerceIn(0f, 1f)

            // Outer Dual-Arc Progress Gauge hugging the circular watch bezel
            DualArcBezelGauge(
                wearerProgress = wearerProgress,
                opponentProgress = opponentProgress,
                ambient = ambient,
                ambientSyncGlint = state.ambientSyncGlint,
                wearerServes = wearerServes,
                opponentServes = opponentServes,
                modifier = Modifier.fillMaxSize(),
            )

            // Inner Split-Court Circle: left = wearer, right = opponent
            val domeInset = if (compact) 7.dp else 8.dp
            Box(
                Modifier
                    .fillMaxSize()
                    .padding(domeInset)
                    .clip(CircleShape)
                    .background(if (ambient) Color.Black else WatchCanvas),
            ) {
                Row(Modifier.fillMaxSize()) {
                    SplitCourtHalf(
                        player = wearer,
                        serves = wearerServes,
                        serveTurn = serveTurn,
                        wideScore = wideScore,
                        compact = compact,
                        ambient = ambient,
                        isWearer = true,
                        background = when {
                            ambient -> Color.Black
                            wearerServes -> ServeCranberry
                            else -> IdleNavy
                        },
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                    )

                    Spacer(
                        Modifier
                            .width(2.5.dp)
                            .fillMaxHeight()
                            .background(if (ambient) Color.Black else WatchCanvas),
                    )

                    SplitCourtHalf(
                        player = opponent,
                        serves = opponentServes,
                        serveTurn = serveTurn,
                        wideScore = wideScore,
                        compact = compact,
                        ambient = ambient,
                        isWearer = false,
                        background = when {
                            ambient -> Color.Black
                            opponentServes -> ServeCobalt
                            else -> IdleNavy
                        },
                        modifier = Modifier.weight(1f).fillMaxHeight(),
                    )
                }
            }

            // Curved system TimeText at the top rim
            if (!ambient) {
                TimeText(modifier = Modifier.align(Alignment.TopCenter))
            }

            // Readable bottom serve / status / match-point pill inside safe circular margin
            val pillText = when {
                ambient -> null
                state.feedback != null -> state.feedback!!.asString()
                state.reconcilingOnWake -> stringResource(R.string.pill_syncing)
                state.waitingForUndo -> stringResource(R.string.pill_checking_last_point)
                state.switchHandsVisible -> stringResource(R.string.pill_switch_hands)
                state.queueStatus != null -> state.queueStatus!!.asString()
                state.connection != null -> state.connection!!.asString()
                !snapshot.canScore -> if (snapshot.isCourtside) {
                    stringResource(R.string.pill_scored_courtside)
                } else {
                    stringResource(
                        R.string.pill_opponent_scoring,
                        snapshot.organizerName?.take(10) ?: stringResource(R.string.role_opponent),
                    )
                }
                matchPoint -> stringResource(R.string.pill_match_point)
                snapshot.isOperator -> stringResource(R.string.pill_operator_tap)
                wearerServes -> stringResource(R.string.pill_player_serves, wearer.name.take(10))
                opponentServes -> stringResource(R.string.pill_player_serves, opponent.name.take(10))
                snapshot.scoringMode == ScoringMode.TwoWatch -> stringResource(
                    if (state.swipeForPoint) R.string.pill_swipe_to_score else R.string.pill_tap_to_score,
                )
                else -> stringResource(R.string.pill_tap_swipe_hint)
            }
            if (pillText != null) {
                val pillAccent = when {
                    matchPoint || state.reconcilingOnWake -> MatchPointGold
                    state.switchHandsVisible || wearerServes -> ServeRose
                    opponentServes -> OpponentArcBlue
                    else -> MutedInk.copy(alpha = 0.6f)
                }
                Box(
                    Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = if (compact) 11.dp else 14.dp)
                        .background(WatchCanvas.copy(alpha = 0.90f), CircleShape)
                        .border(1.dp, pillAccent.copy(alpha = 0.80f), CircleShape)
                        .padding(horizontal = 10.dp, vertical = 3.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        pillText,
                        color = if (matchPoint) MatchPointGold else ScoreInk,
                        fontFamily = WatchPlusJakartaSans,
                        fontSize = if (compact) 10.sp else 10.5.sp,
                        lineHeight = 12.sp,
                        fontWeight = FontWeight.Bold,
                        textAlign = TextAlign.Center,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                    )
                }
            }

            // Floating center Switch-Hands banner (never collides with the bezel arcs)
            if (!ambient) {
                SwitchHandsBanner(
                    visible = state.switchHandsVisible,
                    sequence = state.switchHandsSequence,
                )
            }
        }
    }
}

@Composable
private fun SplitCourtHalf(
    player: WatchPlayer,
    serves: Boolean,
    serveTurn: ServeTurn?,
    wideScore: Boolean,
    compact: Boolean,
    ambient: Boolean,
    isWearer: Boolean,
    background: Color,
    modifier: Modifier = Modifier,
) {
    val nameColor = if (serves || isWearer) ScoreInk else MutedInk
    val scoreColor = if (serves || isWearer) ScoreInk else ScoreInk.copy(alpha = 0.80f)
    val startPad = if (isWearer) (if (compact) 8.dp else 10.dp) else 4.dp
    val endPad = if (isWearer) 4.dp else (if (compact) 8.dp else 10.dp)

    val courtHalfCd = if (serves) {
        stringResource(R.string.a11y_player_score_serving, player.name, player.score.toInt())
    } else {
        stringResource(R.string.a11y_player_score, player.name, player.score.toInt())
    }

    Column(
        modifier
            .background(background)
            .padding(start = startPad, end = endPad, top = 4.dp, bottom = 6.dp)
            .semantics(mergeDescendants = true) {
                contentDescription = courtHalfCd
            },
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(
            player.name,
            color = nameColor,
            fontFamily = WatchPlusJakartaSans,
            fontWeight = FontWeight.Bold,
            fontSize = if (compact) 13.sp else 14.sp,
            lineHeight = 16.sp,
            textAlign = TextAlign.Center,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
        Text(
            player.score.toString(),
            color = scoreColor,
            textAlign = TextAlign.Center,
            maxLines = 1,
            fontFamily = WatchBarlowCondensed,
            fontWeight = FontWeight.Bold,
            style = MaterialTheme.typography.displayLarge.copy(
                fontSize = when {
                    wideScore -> if (compact) 36.sp else 42.sp
                    compact -> 54.sp
                    else -> 64.sp
                },
                lineHeight = when {
                    wideScore -> if (compact) 36.sp else 42.sp
                    compact -> 52.sp
                    else -> 60.sp
                },
                letterSpacing = 0.sp,
                fontFeatureSettings = "tnum",
            ),
        )
        Row(
            Modifier.height(10.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (serves && serveTurn != null) {
                val pips = serveTurn.total.coerceAtMost(5)
                repeat(pips) { index ->
                    val active = index < serveTurn.remaining
                    Box(
                        Modifier
                            .size(5.5.dp)
                            .background(
                                color = when {
                                    active && ambient -> if (isWearer) ServeRose else OpponentArcBlue
                                    active -> ScoreInk
                                    else -> ScoreInk.copy(alpha = 0.28f)
                                },
                                shape = CircleShape,
                            ),
                    )
                }
            } else if (player.isGuest && !ambient) {
                Text(
                    stringResource(R.string.role_guest),
                    color = MutedInk,
                    fontSize = 9.sp,
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                )
            }
        }
    }
}

@Composable
private fun DualArcBezelGauge(
    wearerProgress: Float,
    opponentProgress: Float,
    ambient: Boolean,
    ambientSyncGlint: Boolean,
    wearerServes: Boolean,
    opponentServes: Boolean,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier) {
        val strokeWidth = if (ambient) 2.dp.toPx() else 5.dp.toPx()
        val inset = strokeWidth / 2f + 1.5.dp.toPx()
        val arcSize = Size(size.width - inset * 2, size.height - inset * 2)
        val topLeft = Offset(inset, inset)
        val span = 104f // sweeps cleanly along left and right sides, leaving top/bottom open for clock & pill

        // Left track (wearer: bottom-left 128° sweeping clockwise up to 232°)
        if (!ambient) {
            drawArc(
                color = ServeRose.copy(alpha = 0.18f),
                startAngle = 128f,
                sweepAngle = span,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(strokeWidth, cap = StrokeCap.Round),
            )
        }
        if (wearerProgress > 0f) {
            drawArc(
                color = ServeRose.copy(alpha = if (ambient) 0.55f else 1f),
                startAngle = 128f,
                sweepAngle = span * wearerProgress,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(strokeWidth, cap = StrokeCap.Round),
            )
        }

        // Right track (opponent: bottom-right 52° sweeping counter-clockwise up to -52°)
        if (!ambient) {
            drawArc(
                color = OpponentArcBlue.copy(alpha = 0.18f),
                startAngle = 52f,
                sweepAngle = -span,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(strokeWidth, cap = StrokeCap.Round),
            )
        }
        if (opponentProgress > 0f) {
            drawArc(
                color = OpponentArcBlue.copy(alpha = if (ambient) 0.45f else 1f),
                startAngle = 52f,
                sweepAngle = -span * opponentProgress,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(strokeWidth, cap = StrokeCap.Round),
            )
        }

        // Ambient mode: subtle top-rim emerald glint when a pushed snapshot lands while wrist-down
        if (ambient && ambientSyncGlint) {
            drawArc(
                color = LinkedGreen.copy(alpha = 0.85f),
                startAngle = -115f,
                sweepAngle = 50f,
                useCenter = false,
                topLeft = topLeft,
                size = arcSize,
                style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round),
            )
        }

        // Ambient mode: low-luminance left or right semicircle outline marking the active server on true black
        if (ambient && (wearerServes || opponentServes)) {
            val domeInset = 8.dp.toPx()
            val domeSize = Size(size.width - domeInset * 2, size.height - domeInset * 2)
            val domeTopLeft = Offset(domeInset, domeInset)
            val strokeColor = if (wearerServes) ServeRose.copy(alpha = 0.65f) else OpponentArcBlue.copy(alpha = 0.65f)
            drawArc(
                color = strokeColor,
                startAngle = if (wearerServes) 90f else -90f,
                sweepAngle = 180f,
                useCenter = false,
                topLeft = domeTopLeft,
                size = domeSize,
                style = Stroke(1.3.dp.toPx()),
            )
            drawLine(
                color = strokeColor,
                start = Offset(center.x, domeInset),
                end = Offset(center.x, size.height - domeInset),
                strokeWidth = 1.3.dp.toPx(),
            )
        }
    }
}

@Composable
private fun GestureSelection(state: WatchScoreboardState, back: () -> Unit) {
    val listState = rememberScalingLazyListState(initialCenterItemIndex = 0)
    Box(Modifier.fillMaxSize()) {
        WatchList(listState, PaddingValues(horizontal = 22.dp, vertical = 38.dp), Arrangement.spacedBy(6.dp)) {
            item { ListHeader { Text(stringResource(R.string.header_scoring_gesture)) } }
            item { SelectionChoice(stringResource(R.string.gesture_tap_to_score), !state.swipeForPoint) { state.setPointGesture(false) } }
            item { SelectionChoice(stringResource(R.string.gesture_swipe_to_score), state.swipeForPoint) { state.setPointGesture(true) } }
            item { ScoreButton(stringResource(R.string.action_back_to_actions), enabled = true, onClick = back) }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
    }
}

@Composable
private fun LanguageSelection(store: WatchLanguageStore, back: () -> Unit) {
    val listState = rememberScalingLazyListState(initialCenterItemIndex = 0)
    val selectedOverride = store.selectedOverride
    Box(Modifier.fillMaxSize().background(WatchCanvas)) {
        WatchList(listState, PaddingValues(horizontal = 22.dp, vertical = 42.dp), Arrangement.spacedBy(6.dp)) {
            item { ListHeader { Text(stringResource(R.string.language_picker_title)) } }
            item {
                SelectionChoice(
                    label = "\uD83C\uDF10 ${stringResource(R.string.language_system_default)}",
                    isSelected = selectedOverride == null,
                ) {
                    store.select(null)
                    back()
                }
            }
            AppLanguage.supportedLanguages.forEach { language ->
                item {
                    SelectionChoice(
                        label = "${language.flag} ${language.nativeName}",
                        isSelected = selectedOverride == language,
                    ) {
                        store.select(language)
                        back()
                    }
                }
            }
            item { ScoreButton(stringResource(R.string.action_back), enabled = true, onClick = back) }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
    }
}

@Composable
private fun SelectionChoice(label: String, isSelected: Boolean, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    Button(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth().semantics { selected = isSelected },
        colors = ButtonDefaults.buttonColors(
            containerColor = if (isSelected) ServeCranberry else colors.surfaceContainer,
            contentColor = ScoreInk,
        ),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(label, Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (isSelected) Text("✓", Modifier.padding(start = 4.dp), fontWeight = FontWeight.Bold)
        }
    }
}

@Composable
private fun AbandonConfirmation(state: WatchScoreboardState, snapshot: WatchSnapshot?, back: () -> Unit) {
    val listState = rememberScalingLazyListState(initialCenterItemIndex = 0)
    Box(Modifier.fillMaxSize()) {
        WatchList(listState, PaddingValues(horizontal = 22.dp, vertical = 38.dp), Arrangement.spacedBy(6.dp)) {
            item { StatusText(stringResource(R.string.abandon_confirm_prompt)) }
            item {
                ScoreButton(stringResource(R.string.action_abandon_game), enabled = snapshot?.canAbandon == true && state.canWrite, destructive = true) {
                    if (snapshot != null) state.abandon(snapshot)
                    back()
                }
            }
            item { ScoreButton(stringResource(R.string.action_cancel), enabled = true, onClick = back) }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
    }
}

@Composable
private fun ManagementPage(
    game: WatchGame,
    snapshot: WatchSnapshot?,
    state: WatchScoreboardState,
    listState: ScalingLazyListState,
    chooseGesture: () -> Unit,
    chooseLanguage: () -> Unit,
    confirmAbandon: () -> Unit,
) {
    val languageStore = LocalWatchLanguageStore.current
    val invitation = state.invitation
    val connection = state.connection
    Box(Modifier.fillMaxSize()) {
        WatchList(
            listState,
            contentPadding = PaddingValues(horizontal = 24.dp, vertical = 42.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterVertically),
        ) {
            item { ListHeader { Text(stringResource(R.string.header_game_actions)) } }
            if (snapshot != null && snapshot.isCourtside && snapshot.result == null) {
                item { StatusText(stringResource(R.string.status_scored_on_courtside), color = MutedInk) }
            }
            if (snapshot != null && snapshot.isOperator && !snapshot.isCourtside && snapshot.result == null) {
                val ordered = state.displayedPlayers(snapshot)
                val detail = if (ordered.size == 2) "${ordered[0].name} ↔ ${ordered[1].name}" else null
                item { ScoreButton(stringResource(R.string.action_swap_sides), enabled = true, detail = detail, onClick = state::toggleSwapSides) }
            }
            if (snapshot != null && state.canTakeOver) {
                item {
                    StatusText(
                        stringResource(
                            R.string.status_player_is_scoring,
                            snapshot.organizerName ?: stringResource(R.string.role_your_opponent),
                        ),
                        color = MutedInk,
                    )
                }
                item { ScoreButton(stringResource(R.string.action_take_over), enabled = true, prominent = true) { state.takeOver(snapshot) } }
            }
            if (snapshot != null && (snapshot.canChangeScoringMode || (snapshot.modeVersion ?: 0) > 0)) {
                item { StatusText(snapshot.scoringMode.localizedWatchLabel(), color = MutedInk) }
            }
            if (snapshot?.scoringMode == ScoringMode.TwoWatch && snapshot.result == null) {
                item {
                    ScoreButton(
                        stringResource(R.string.header_scoring_gesture),
                        enabled = true,
                        detail = stringResource(if (state.swipeForPoint) R.string.gesture_swipe_to_score else R.string.gesture_tap_to_score),
                        onClick = chooseGesture,
                    )
                }
            }
            if (snapshot != null && state.canChangeScoringMode) {
                item {
                    ScoreButton(
                        stringResource(
                            if (snapshot.scoringMode == ScoringMode.TwoWatch) R.string.action_switch_one_scorer
                            else R.string.action_enable_two_watch,
                        ),
                        enabled = true,
                    ) { state.changeScoringMode(snapshot) }
                }
            }
            if (state.modeChangePending) item { StatusText(stringResource(R.string.status_checking_scoring_mode), color = MutedInk) }
            state.queueStatus?.let { status -> item { StatusText(status.asString()) } }
            if (snapshot != null) {
                if (state.pendingGame == game) {
                    item { ScoreButton(stringResource(R.string.action_retry_same), state.canRetry, prominent = true, onClick = state::retry) }
                } else if (state.hasQueuedUndo) {
                    item {
                        ScoreButton(
                            stringResource(R.string.action_undo),
                            enabled = true,
                            detail = stringResource(R.string.detail_latest_point),
                        ) { state.undoLatest(hold = false) }
                    }
                } else {
                    if (snapshot.canFinish) {
                        item { ScoreButton(stringResource(R.string.action_finish), state.canWrite, prominent = true) { state.finish(snapshot) } }
                    }
                    state.correctionTarget(snapshot, WatchCommandKind.Undo)?.let { target ->
                        item {
                            ScoreButton(stringResource(R.string.action_undo), state.canWrite, detail = target.localizedLabel()) {
                                state.undoLatest(hold = false)
                            }
                        }
                    }
                    state.correctionTarget(snapshot, WatchCommandKind.Redo)?.let { target ->
                        item {
                            ScoreButton(stringResource(R.string.action_redo), state.canWrite, detail = target.localizedLabel()) {
                                state.correct(snapshot, WatchCommandKind.Redo)
                            }
                        }
                    }
                }
            }
            if (snapshot?.canAbandon == true) {
                item { ScoreButton(stringResource(R.string.action_abandon_game), enabled = state.canWrite, destructive = true, onClick = confirmAbandon) }
            }
            if (invitation != null && invitation.game == game && connection == null) {
                item { ScoreButton(stringResource(R.string.action_open_on_phone), enabled = !state.busy) { state.openOnPhone(invitation) } }
            }
            item { ScoreButton(stringResource(R.string.action_games), enabled = !state.busy, onClick = state::showOffers) }
            item {
                ScoreButton(
                    stringResource(R.string.action_victory_haptics),
                    enabled = true,
                    detail = stringResource(if (state.victoryHaptics) R.string.state_on else R.string.state_off),
                    onClick = state::toggleVictoryHaptics,
                )
            }
            if (languageStore != null) {
                item {
                    val effective = languageStore.effectiveLanguage
                    ScoreButton(
                        stringResource(R.string.language_picker_title),
                        enabled = true,
                        detail = "${effective.flag} ${effective.nativeName}",
                        onClick = chooseLanguage,
                    )
                }
            }
            snapshot?.result?.let { item { StatusText(snapshot.localizedResult()) } }
            if (connection != null) item { StatusText(connection.asString()) }
            state.feedback?.let { feedback -> item { StatusText(feedback.asString()) } }
        }
        TimeText(modifier = Modifier.align(Alignment.TopCenter))
    }
}

@Composable
private fun WatchActiveGame.localizedTitle(): String = when {
    isOperator && !firstPlayerName.isNullOrBlank() && !secondPlayerName.isNullOrBlank() ->
        stringResource(R.string.matchup_vs, firstPlayerName!!, secondPlayerName!!)
    isOperator -> opponentName
    else -> stringResource(R.string.versus_opponent, opponentName)
}

@Composable
private fun ScoringMode.localizedWatchLabel(): String = stringResource(
    when (this) {
        ScoringMode.Single -> R.string.scoring_mode_single
        ScoringMode.TwoWatch -> R.string.scoring_mode_two_watch
        ScoringMode.Courtside -> R.string.scoring_mode_courtside
    },
)

@Composable
private fun WatchCorrection.localizedLabel(): String = when (kind) {
    WatchCorrectionKind.Abandon -> stringResource(R.string.action_abandon_game)
    WatchCorrectionKind.AwardPoint -> {
        val name = playerName
        if (!name.isNullOrBlank()) stringResource(R.string.correction_point_for, name)
        else label
    }
    null -> label
}

@Composable
private fun WatchSnapshot.localizedResult(): String {
    val raw = result ?: return ""
    val winner = winnerId?.let { id -> players.firstOrNull { it.id == id } }
        ?: players.firstOrNull { raw == "${it.name} wins" }
    return when {
        winner != null -> stringResource(R.string.result_player_wins, winner.name)
        raw == "Game abandoned" -> stringResource(R.string.result_abandoned)
        raw == "Game tied" -> stringResource(R.string.result_tied)
        else -> stringResource(R.string.result_finished)
    }
}

@Composable
private fun WatchList(
    listState: ScalingLazyListState,
    contentPadding: PaddingValues,
    verticalArrangement: Arrangement.Vertical,
    content: ScalingLazyListScope.() -> Unit,
) {
    Box(Modifier.fillMaxSize()) {
        ScalingLazyColumn(
            state = listState,
            modifier = Modifier.fillMaxSize().clip(CircleShape),
            contentPadding = contentPadding,
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = verticalArrangement,
            autoCentering = null,
            content = content,
        )
        if (listState.isScrollInProgress) {
            ScrollIndicator(state = listState, modifier = Modifier.align(Alignment.CenterEnd))
        }
    }
}

@Composable
internal fun StatusText(text: String, modifier: Modifier = Modifier, color: Color = ScoreInk) {
    Text(
        text,
        color = color,
        style = MaterialTheme.typography.bodySmall,
        textAlign = TextAlign.Center,
        modifier = modifier.semantics { liveRegion = LiveRegionMode.Polite },
    )
}

@Composable
internal fun ScoreButton(
    label: String,
    enabled: Boolean,
    detail: String? = null,
    prominent: Boolean = false,
    destructive: Boolean = false,
    onClick: () -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    val container = when {
        prominent -> colors.primary
        destructive -> Color(UchivaTokens.Dark.abandoned)
        else -> colors.surfaceContainer
    }
    val content = when {
        prominent -> colors.onPrimary
        destructive -> Color(UchivaTokens.Dark.abandonedText)
        else -> colors.onSurface
    }
    Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.fillMaxWidth(),
        shape = CircleShape,
        colors = ButtonDefaults.buttonColors(
            containerColor = container,
            contentColor = content,
            disabledContainerColor = colors.onBackground.copy(alpha = 0.10f),
            disabledContentColor = colors.onBackground.copy(alpha = 0.45f),
        ),
        contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
    ) {
        Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
            Text(label, textAlign = TextAlign.Center, fontWeight = FontWeight.SemiBold)
            if (detail != null) {
                Text(
                    detail,
                    style = MaterialTheme.typography.labelSmall,
                    color = content.copy(alpha = 0.78f),
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}
