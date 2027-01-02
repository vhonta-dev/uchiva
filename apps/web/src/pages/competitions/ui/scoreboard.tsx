import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Fragment, useEffect, useRef, useState } from "react";
import { useIntl } from "react-intl";
import { useLocation, useNavigate, useParams } from "react-router";
import { scheduleAchievementsRefresh } from "@/entities/achievement";
import {
  abandonGame,
  applyCompetitionWrite,
  awardPoint,
  type Competition,
  type CompetitionGame,
  changeScoringMode,
  competitionGameHref,
  competitionHref,
  createRematch,
  dismissGame,
  displayName,
  gameResult,
  type PointAction,
  rosterRole,
  type ScoringModeAction,
  takeOverScoring,
} from "@/entities/competition";
import { Avatar } from "@/entities/player";
import { ApiError } from "@/shared/api/request";
import { formatCorrectionTargetLabel } from "@/shared/i18n";
import { enterCourtsideLock } from "@/shared/lib/courtside-lock";
import { Icon } from "@/shared/ui/icon";
import { RequestError } from "@/shared/ui/request-state";
import { StatusBadge } from "@/shared/ui/status-badge";
import { useGameCorrection } from "../model/use-game-correction";
import { useScoreboardNavigation } from "../model/use-scoreboard-navigation";
import { GameHistory } from "./game-history";
import { CompetitionView } from "./view";

function GameClock({ game }: { game: CompetitionGame }) {
  const intl = useIntl();
  const running = game.status === "in_progress";
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [running]);
  const start = Date.parse(game.createdAt);
  const end = running ? now : Date.parse(game.endedAt ?? "");
  if (!Number.isFinite(end - start))
    return (
      <span className="text-sm text-muted-foreground">
        {intl.formatMessage({ id: "scoreboard.durationUnavailable" })}
      </span>
    );
  const elapsed = Math.max(0, Math.floor((end - start) / 1000));
  const minutes = String(Math.floor(elapsed / 60)).padStart(2, "0");
  const seconds = String(elapsed % 60).padStart(2, "0");
  return (
    <span
      className="uchiva-clock"
      data-running={running}
      role="timer"
      aria-label={intl.formatMessage({
        id: running
          ? "scoreboard.clockRunningAria"
          : "scoreboard.clockStoppedAria",
      })}
    >
      {minutes}:{seconds}
    </span>
  );
}

const COURTSIDE_UNLOCK_MS = 2000;

function HoldToUnlockButton({ onUnlock }: { onUnlock: () => void }) {
  const intl = useIntl();
  const [progress, setProgress] = useState(0);
  const timer = useRef<number | null>(null);
  const startedAt = useRef<number | null>(null);

  const stop = () => {
    if (timer.current !== null) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
    startedAt.current = null;
    setProgress(0);
  };

  useEffect(
    () => () => {
      if (timer.current !== null) {
        window.clearInterval(timer.current);
        timer.current = null;
      }
    },
    [],
  );

  const start = () => {
    if (timer.current !== null) return;
    startedAt.current = Date.now();
    setProgress(0.05);
    timer.current = window.setInterval(() => {
      if (startedAt.current === null) return;
      const elapsed = Date.now() - startedAt.current;
      const fraction = Math.min(1, elapsed / COURTSIDE_UNLOCK_MS);
      setProgress(fraction);
      if (fraction >= 1) {
        stop();
        onUnlock();
      }
    }, 50);
  };

  return (
    <button
      type="button"
      className="relative min-h-11 overflow-hidden rounded-full border border-primary/50 bg-card px-4 text-sm font-semibold select-none touch-none focus-visible:outline-2"
      aria-label={intl.formatMessage({ id: "scoreboard.unlockAria" })}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          start();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === "Enter" || event.key === " ") stop();
      }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0 left-0 bg-primary/20 transition-[width] duration-75"
        style={{ width: `${Math.round(progress * 100)}%` }}
      />
      <span className="relative">
        {intl.formatMessage({
          id:
            progress > 0 ? "scoreboard.keepHolding" : "scoreboard.holdToUnlock",
        })}
      </span>
    </button>
  );
}

function useCourtsideWakeLock(active: boolean) {
  useEffect(() => {
    if (
      !active ||
      typeof navigator === "undefined" ||
      !("wakeLock" in navigator)
    )
      return;
    let released = false;
    let sentinel: { release: () => Promise<void> } | null = null;
    const wakeLock = (
      navigator as Navigator & {
        wakeLock?: {
          request: (
            type: "screen",
          ) => Promise<{ release: () => Promise<void> }>;
        };
      }
    ).wakeLock;

    async function acquire() {
      if (released || !wakeLock) return;
      try {
        sentinel = await wakeLock.request("screen");
      } catch {
        // Wake Lock is best-effort across browsers.
      }
    }

    function onVisibility() {
      if (document.visibilityState === "visible") void acquire();
    }

    void acquire();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", onVisibility);
      void sentinel?.release().catch(() => {});
    };
  }, [active]);
}

function Scoreboard({
  competition,
  game,
  playerId,
  refresh,
  refreshing,
}: {
  competition: Competition;
  game: CompetitionGame;
  playerId: string;
  refresh: () => void;
  refreshing: boolean;
}) {
  const intl = useIntl();
  const client = useQueryClient();
  const confirmAbandon = useRef<HTMLDialogElement>(null);
  const location = useLocation();
  const initialLocked =
    Boolean(
      (location.state as { courtsideLocked?: boolean } | null)?.courtsideLocked,
    ) && game.scoringMode === "courtside";
  const [observedLive, setObservedLive] = useState(
    game.status === "in_progress",
  );
  const [showHistory, setShowHistory] = useState(game.status !== "in_progress");
  const [swappedSides, setSwappedSides] = useState(false);
  const [courtsideFullscreen, setCourtsideFullscreen] = useState(
    game.scoringMode === "courtside" && game.status === "in_progress",
  );
  const [courtsideLocked, setCourtsideLocked] = useState(initialLocked);
  const previousStatusRef = useRef(game.status);
  const navigate = useNavigate();
  useScoreboardNavigation(competition, game, playerId);
  const refreshSaved = (saved: CompetitionGame) =>
    applyCompetitionWrite(client, competition.id, playerId, saved);
  useEffect(() => {
    if (game.status === "in_progress") setObservedLive(true);
    else setShowHistory(true);
  }, [game.status]);
  useEffect(() => {
    const previous = previousStatusRef.current;
    previousStatusRef.current = game.status;
    if (
      previous !== game.status &&
      (game.status === "finished" || previous === "finished")
    ) {
      return scheduleAchievementsRefresh(client, playerId);
    }
    return undefined;
  }, [client, game.status, playerId]);
  const abandon = useMutation({
    mutationFn: () => abandonGame(competition.id, game.id),
    onSuccess: (saved) => {
      confirmAbandon.current?.close();
      return refreshSaved(saved);
    },
    onError: refresh,
  });
  const point = useMutation({
    mutationFn: (action: PointAction) =>
      awardPoint(competition.id, game.id, action),
    onSuccess: (saved, action) => {
      const scoredName = displayName(competition, action.playerId, intl);
      return refreshSaved(
        saved.historyVersion !== undefined && !saved.history
          ? {
              ...saved,
              history: {
                version: saved.historyVersion,
                undo: {
                  targetId: action.actionId,
                  kind: "award_point",
                  playerName: scoredName,
                  label: `Point for ${scoredName}`,
                },
                redo: null,
              },
            }
          : saved,
      );
    },
    onError: refresh,
  });

  const rematch = useMutation({
    mutationFn: (action: {
      source: string;
      actionId: string;
      expectedHistoryVersion?: number | undefined;
    }) =>
      createRematch(competition.id, action.source, {
        actionId: action.actionId,
        expectedHistoryVersion: action.expectedHistoryVersion,
      }),
    onSuccess: refreshSaved,
    onError: refresh,
  });
  const finish = useMutation({
    mutationFn: (version: number) =>
      dismissGame(competition.id, game.id, version),
    onSuccess: refreshSaved,
    onError: refresh,
  });
  const takeOver = useMutation({
    mutationFn: () =>
      takeOverScoring(competition.id, game.id, game.modeVersion),
    onSuccess: refreshSaved,
    onError: refresh,
  });
  const modeChange = useMutation({
    mutationFn: (action: ScoringModeAction) =>
      changeScoringMode(competition.id, game.id, action),
    onSuccess: refreshSaved,
    onError: refresh,
  });
  // Tell a former scorer who took over, once their view sees the new organizer.
  const [newScorerId, setNewScorerId] = useState<string>();
  const previousCreatorId = useRef(game.creatorId);
  useEffect(() => {
    const previous = previousCreatorId.current;
    previousCreatorId.current = game.creatorId;
    if (game.creatorId === playerId) setNewScorerId(undefined);
    else if (previous === playerId) setNewScorerId(game.creatorId);
  }, [game.creatorId, playerId]);

  const gameOrganizer = playerId === game.creatorId;
  const twoWatch = game.scoringMode === "two-watch";
  const courtside = game.scoringMode === "courtside";
  const participant = game.players.some(({ id }) => id === playerId);
  const viewerIsRosterOperator = competition.roster.some(
    (member) => member.id === playerId && rosterRole(member) === "operator",
  );
  const isOperatorScoring = gameOrganizer && !participant;
  const scorerIsOperator = !game.players.some(
    ({ id }) => id === game.creatorId,
  );
  const hasGuest = game.players.some(
    ({ id }) =>
      rosterRole(competition.roster.find((member) => member.id === id)) ===
      "guest",
  );
  const live = competition.status === "open" && game.status === "in_progress";
  useCourtsideWakeLock(courtside && live && gameOrganizer);
  useEffect(() => {
    if (courtside && live && gameOrganizer) setCourtsideFullscreen(true);
    if (!courtside) {
      setCourtsideFullscreen(false);
      setCourtsideLocked(false);
    }
  }, [courtside, live, gameOrganizer]);
  useEffect(() => {
    if (courtside && courtsideLocked) {
      return enterCourtsideLock();
    }
    return undefined;
  }, [courtside, courtsideLocked]);
  const correction = useGameCorrection(competition.id, game, playerId);
  const hasRematch = competition.games.some(
    ({ rematchOfId }) => rematchOfId === game.id,
  );
  const finishVersion =
    gameOrganizer &&
    game.status === "finished" &&
    !hasRematch &&
    game.dismissalRevision === undefined
      ? game.historyVersion
      : undefined;
  const canCorrect =
    (gameOrganizer || (twoWatch && participant)) &&
    competition.status === "open" &&
    !hasRematch;
  const competitionOrganizer = playerId === competition.organizer?.id;
  const canScore = gameOrganizer && live && !twoWatch;
  const canSwitchTwoWatch = gameOrganizer && live && participant && !hasGuest;
  const canSwitchMode = gameOrganizer && live;
  const canTakeOver =
    !gameOrganizer &&
    (participant || viewerIsRosterOperator) &&
    live &&
    !twoWatch;
  const canAbandon =
    (competitionOrganizer || participant || gameOrganizer) && live;
  const canRematch =
    gameOrganizer &&
    (participant || viewerIsRosterOperator) &&
    competition.status === "open" &&
    !hasRematch &&
    Boolean(game.winnerId);
  const displayedPlayers =
    (isOperatorScoring || courtside) && swappedSides
      ? [...game.players].reverse()
      : game.players;
  const nextServerId =
    competition.status === "open" && game.status === "in_progress"
      ? game.nextServerId
      : undefined;
  const switchHands = game.status === "in_progress" && game.switchHands;
  const pendingPoint =
    gameOrganizer && point.isPending ? point.variables : undefined;
  const savedGame = point.data;
  const savedPoint =
    gameOrganizer &&
    savedGame &&
    savedGame.historyVersion === game.historyVersion &&
    game.players.every(({ id, score }) =>
      savedGame.players.some(
        (player) => player.id === id && player.score === score,
      ),
    )
      ? point.variables
      : undefined;
  const retryAction =
    point.error &&
    (!(point.error instanceof ApiError) ||
      point.error.status === 0 ||
      point.error.status >= 500 ||
      point.error.status < 400)
      ? point.variables
      : undefined;
  const correctionBusy =
    correction.pending || (canCorrect && Boolean(correction.retry));
  const gameWritePending =
    point.isPending ||
    abandon.isPending ||
    rematch.isPending ||
    finish.isPending ||
    takeOver.isPending ||
    modeChange.isPending;

  function submitScoringMode(mode: ScoringModeAction["mode"]) {
    const modeVersion = game.modeVersion ?? 0;
    const previous = modeChange.variables;
    modeChange.mutate(
      previous?.mode === mode &&
        previous.modeVersion === modeVersion &&
        modeChange.isError
        ? previous
        : { mode, modeVersion, actionId: crypto.randomUUID() },
    );
  }

  function startRematch(keepLocked = false) {
    if (rematch.isPending) return;
    const previous = rematch.variables;
    const action =
      previous?.source === game.id &&
      previous.expectedHistoryVersion === game.historyVersion
        ? previous
        : {
            source: game.id,
            actionId: crypto.randomUUID(),
            expectedHistoryVersion: game.historyVersion,
          };
    rematch.mutate(action, {
      onSuccess: (created) =>
        navigate(competitionGameHref(competition.id, created.id), {
          state: keepLocked ? { courtsideLocked: true } : undefined,
        }),
    });
  }

  function awardTo(targetPlayerId: string) {
    if (
      !canScore ||
      point.isPending ||
      abandon.isPending ||
      correctionBusy ||
      retryAction
    ) {
      return;
    }
    point.mutate({
      playerId: targetPlayerId,
      actionId: crypto.randomUUID(),
      modeVersion: game.modeVersion,
    });
  }

  const showCourtsideOverlay =
    courtside && (courtsideLocked || (courtsideFullscreen && gameOrganizer));

  if (showCourtsideOverlay) {
    const endedRemotely =
      !live && (game.status === "abandoned" || competition.status !== "open");
    const undoTarget = canCorrect ? correction.target("undo") : null;
    return (
      <section
        aria-label={intl.formatMessage({ id: "scoreboard.courtsideAria" })}
        className="fixed inset-0 z-50 flex flex-col gap-3 bg-background p-3 sm:p-5"
      >
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            {!courtsideLocked && (
              <button
                type="button"
                className="min-h-10 rounded-full border px-3 text-sm font-medium hover:bg-secondary"
                onClick={() => setCourtsideFullscreen(false)}
              >
                {intl.formatMessage({ id: "scoreboard.standardView" })}
              </button>
            )}
            <span className="rounded-full border border-primary/40 bg-secondary px-3 py-1 text-xs font-semibold text-primary">
              {intl.formatMessage({
                id: courtsideLocked
                  ? "scoreboard.courtsideLocked"
                  : "scoreboard.courtsideDevice",
              })}
            </span>
            <span className="truncate text-sm font-medium text-muted-foreground">
              {intl.formatMessage(
                { id: "scoreboard.courtsideTitle" },
                { competition: competition.name, target: game.target },
              )}
            </span>
            <GameClock game={game} />
          </div>
          <div className="flex items-center gap-2">
            {courtsideLocked ? (
              endedRemotely ? (
                <button
                  type="button"
                  className="action"
                  onClick={() => {
                    setCourtsideLocked(false);
                    setCourtsideFullscreen(false);
                  }}
                >
                  {intl.formatMessage({ id: "scoreboard.unlockReturn" })}
                </button>
              ) : (
                <HoldToUnlockButton
                  onUnlock={() => setCourtsideLocked(false)}
                />
              )
            ) : (
              <>
                {typeof document !== "undefined" &&
                  document.documentElement.requestFullscreen && (
                    <button
                      type="button"
                      className="min-h-10 rounded-full border px-3 text-sm font-medium hover:bg-secondary"
                      onClick={() => {
                        if (document.fullscreenElement) {
                          void document.exitFullscreen().catch(() => {});
                        } else {
                          void document.documentElement
                            .requestFullscreen()
                            .catch(() => {});
                        }
                      }}
                    >
                      {intl.formatMessage({ id: "scoreboard.fullscreen" })}
                    </button>
                  )}
                <button
                  type="button"
                  className="min-h-10 rounded-full border border-primary/50 bg-secondary px-3 text-sm font-semibold text-primary hover:bg-secondary/80"
                  onClick={() => setCourtsideLocked(true)}
                >
                  {intl.formatMessage({ id: "scoreboard.lockScreen" })}
                </button>
              </>
            )}
          </div>
        </header>

        {switchHands && (
          <p
            role="status"
            className="rounded-xl bg-[var(--uchiva-live)] px-4 py-2 text-center text-base font-bold text-[var(--uchiva-live-text)]"
          >
            {intl.formatMessage({ id: "scoreboard.switchHandsCue" })}
          </p>
        )}

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 landscape:grid-cols-2 sm:gap-5">
          {displayedPlayers.map((player, index) => {
            const originalIndex = game.players.findIndex(
              ({ id }) => id === player.id,
            );
            const tintIndex = originalIndex >= 0 ? originalIndex : index;
            const name = displayName(competition, player.id, intl);
            const member = competition.roster.find(
              ({ id }) => id === player.id,
            );
            const guest = member?.role === "guest";
            const winner = game.winnerId === player.id;
            const serving = nextServerId === player.id;
            const totalPoints = game.players.reduce(
              (sum, entry) => sum + entry.score,
              0,
            );
            const isDeuce =
              game.players.length === 2 &&
              game.players.every((entry) => entry.score >= game.target - 1);
            const servesLeft = isDeuce ? 1 : 2 - (totalPoints % 2);
            const accentVar =
              tintIndex === 0
                ? "var(--uchiva-chart-first)"
                : "var(--uchiva-chart-second)";
            return (
              <button
                key={player.id}
                type="button"
                aria-label={intl.formatMessage(
                  {
                    id: canScore
                      ? "scoreboard.addPointCourtsideAria"
                      : "scoreboard.playerScoreAria",
                  },
                  { name, score: player.score },
                )}
                disabled={
                  !canScore ||
                  gameWritePending ||
                  correctionBusy ||
                  Boolean(retryAction)
                }
                onClick={() => awardTo(player.id)}
                className="uchiva-score-panel flex h-full min-h-[12rem] flex-col items-center justify-center gap-2 p-4 text-center transition active:scale-[0.99] disabled:cursor-default"
                data-tint={tintIndex}
                data-serving={serving || undefined}
                data-winner={winner || undefined}
                data-animate={(winner && observedLive) || undefined}
              >
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Avatar
                    player={member ?? { displayName: name }}
                    guest={guest}
                  />
                  <span className="text-xl font-bold sm:text-2xl">{name}</span>
                  {guest && (
                    <span className="rounded-full border border-dashed px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      {intl.formatMessage({ id: "competitions.role.guest" })}
                    </span>
                  )}
                </div>
                <span
                  className="inline-flex min-h-6 items-center gap-1.5 text-sm font-semibold"
                  style={{ color: accentVar }}
                >
                  {serving ? (
                    <>
                      <span
                        className="inline-flex items-center gap-1"
                        aria-hidden="true"
                      >
                        <span
                          className="size-2 rounded-full"
                          style={{ backgroundColor: accentVar }}
                        />
                        <span
                          className="size-2 rounded-full"
                          style={{
                            backgroundColor: accentVar,
                            opacity: servesLeft >= 2 ? 1 : 0.25,
                          }}
                        />
                      </span>
                      {intl.formatMessage({ id: "scoreboard.servesNext" })}
                    </>
                  ) : winner ? (
                    intl.formatMessage({ id: "scoreboard.winnerBadge" })
                  ) : (
                    ""
                  )}
                </span>
                <span
                  className="font-bold leading-none tabular-nums"
                  style={{
                    fontFamily: "var(--font-display, inherit)",
                    fontSize: "clamp(4.5rem, 16vw, 11rem)",
                  }}
                >
                  {player.score}
                </span>
                {canScore && (
                  <span
                    className="mt-2 rounded-full px-6 py-2 text-base font-semibold text-white"
                    style={{ backgroundColor: accentVar }}
                  >
                    {intl.formatMessage({
                      id:
                        pendingPoint?.playerId === player.id
                          ? "app.saving"
                          : "scoreboard.plusOnePoint",
                    })}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {(point.error || correction.error || rematch.error || finish.error) && (
          <div className="space-y-2">
            {point.error && (
              <RequestError
                error={point.error}
                {...(retryAction && {
                  retry: () => point.mutate(retryAction),
                  retryLabel: intl.formatMessage(
                    { id: "scoreboard.retryPoint" },
                    {
                      name: displayName(
                        competition,
                        retryAction.playerId,
                        intl,
                      ),
                    },
                  ),
                })}
              />
            )}
            {correction.error && <RequestError error={correction.error} />}
            {rematch.error && <RequestError error={rematch.error} />}
            {finish.error && <RequestError error={finish.error} />}
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-center gap-3">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-full border bg-card/90 p-1 shadow-sm backdrop-blur">
            <button
              type="button"
              className="min-h-10 rounded-full px-4 text-sm font-semibold hover:bg-secondary"
              onClick={() => setSwappedSides((current) => !current)}
            >
              {intl.formatMessage({ id: "scoreboard.swapShort" })}
            </button>
            {(["undo", "redo"] as const).map((direction) => {
              const target = canCorrect ? correction.target(direction) : null;
              const label = intl.formatMessage({
                id:
                  direction === "undo"
                    ? "scoreboard.undoShort"
                    : "scoreboard.redoShort",
              });
              return (
                <Fragment key={direction}>
                  <span
                    className="h-5 w-px bg-[var(--uchiva-border)]"
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    className="min-h-10 rounded-full px-4 text-sm font-semibold hover:bg-secondary disabled:opacity-40"
                    disabled={
                      !target ||
                      gameWritePending ||
                      correctionBusy ||
                      Boolean(retryAction)
                    }
                    onClick={() => correction.correct(direction)}
                  >
                    {label}
                  </button>
                </Fragment>
              );
            })}
            {game.status === "finished" && canRematch && (
              <>
                <span
                  className="h-5 w-px bg-[var(--uchiva-border)]"
                  aria-hidden="true"
                />
                <button
                  type="button"
                  className="action min-h-10 rounded-full px-5"
                  disabled={gameWritePending || correctionBusy}
                  onClick={() => startRematch(courtsideLocked)}
                >
                  {intl.formatMessage({
                    id: rematch.isPending
                      ? "scoreboard.startingRematch"
                      : "scoreboard.rematch",
                  })}
                </button>
              </>
            )}
            {game.status === "finished" && finishVersion !== undefined && (
              <button
                type="button"
                className="min-h-10 rounded-full px-4 text-sm font-semibold hover:bg-secondary"
                disabled={gameWritePending || correctionBusy}
                onClick={() =>
                  finish.mutate(finishVersion, {
                    onSuccess: () => {
                      setCourtsideLocked(false);
                      navigate(competitionHref(competition.id), {
                        replace: true,
                      });
                    },
                  })
                }
              >
                {intl.formatMessage({
                  id: finish.isPending
                    ? "scoreboard.finishing"
                    : "scoreboard.finish",
                })}
              </button>
            )}
          </div>
          {live && undoTarget && (
            <span className="hidden text-xs font-medium text-muted-foreground sm:inline">
              {intl.formatMessage(
                { id: "scoreboard.lastAction" },
                { target: formatCorrectionTargetLabel(intl, undoTarget) },
              )}
            </span>
          )}
          {game.status === "abandoned" && <StatusBadge status="abandoned" />}
        </footer>
      </section>
    );
  }

  return (
    <section
      aria-label={intl.formatMessage({ id: "scoreboard.aria" })}
      className="panel space-y-4"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-muted-foreground">
            {intl.formatMessage(
              { id: "scoreboard.firstToWinByTwo" },
              { target: game.target },
            )}
          </p>
          {courtside && (
            <span className="rounded-full border border-primary/40 bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary">
              {intl.formatMessage({ id: "scoreboard.courtsideDevice" })}
            </span>
          )}
          {isOperatorScoring ? (
            <span className="rounded-full border border-primary/40 bg-secondary px-2.5 py-0.5 text-xs font-semibold text-primary">
              {intl.formatMessage({ id: "scoreboard.operatorKeepingScore" })}
            </span>
          ) : (
            scorerIsOperator && (
              <span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                {intl.formatMessage(
                  { id: "scoreboard.operatorName" },
                  { name: displayName(competition, game.creatorId, intl) },
                )}
              </span>
            )
          )}
          {courtside && gameOrganizer && live && (
            <button
              type="button"
              className="rounded-full border border-primary/50 bg-secondary px-3 py-0.5 text-xs font-semibold text-primary hover:bg-secondary/80"
              onClick={() => setCourtsideFullscreen(true)}
            >
              {intl.formatMessage({ id: "scoreboard.openCourtside" })}
            </button>
          )}
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <GameClock game={game} />
            {live && <StatusBadge status="in_progress" />}
            {game.status === "finished" && (
              <StatusBadge
                status={game.status}
                label={intl.formatMessage(
                  { id: "game.result.wins" },
                  { name: displayName(competition, game.winnerId, intl) },
                )}
              />
            )}
            {game.status === "abandoned" && (
              <StatusBadge status={game.status} />
            )}
          </div>
          <button
            type="button"
            aria-label={intl.formatMessage({ id: "scoreboard.refreshGame" })}
            aria-busy={refreshing}
            title={intl.formatMessage({ id: "scoreboard.refreshGame" })}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border hover:bg-secondary focus-visible:outline-2 disabled:opacity-50"
            onClick={refresh}
            disabled={refreshing}
          >
            <Icon
              name="refresh"
              className={
                refreshing ? "size-5 motion-safe:animate-spin" : "size-5"
              }
            />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-6">
        {displayedPlayers.map((player, index) => {
          const name = displayName(competition, player.id, intl);
          const member = competition.roster.find(({ id }) => id === player.id);
          const guest = member?.role === "guest";
          const winner = game.winnerId === player.id;
          return (
            <div
              key={player.id}
              className="uchiva-score-panel"
              data-tint={index}
              data-serving={nextServerId === player.id || undefined}
              data-winner={winner || undefined}
              data-animate={(winner && observedLive) || undefined}
            >
              {winner && (
                <span
                  className="uchiva-victory-shimmer"
                  data-animate={observedLive || undefined}
                  aria-hidden="true"
                />
              )}
              <Avatar player={member ?? { displayName: name }} guest={guest} />
              <h2 className="uchiva-player-name">
                {name}
                {guest && (
                  <span className="mt-1 block text-xs font-medium text-muted-foreground">
                    {intl.formatMessage({ id: "competitions.role.guest" })}
                  </span>
                )}
                {nextServerId && (
                  <span className="mt-1 block min-h-5 text-xs leading-5 font-semibold text-primary">
                    {nextServerId === player.id &&
                      ` ${intl.formatMessage({ id: "scoreboard.servesNext" })}`}
                  </span>
                )}
              </h2>
              <p className="uchiva-score">
                {player.score}
                {winner && (
                  <span className="sr-only">
                    {" "}
                    {intl.formatMessage({ id: "scoreboard.winnerSr" })}
                  </span>
                )}
              </p>
              {(canScore || savedPoint?.playerId === player.id) && (
                <p
                  aria-hidden="true"
                  className="min-h-5 text-xs leading-5 font-semibold"
                >
                  {pendingPoint?.playerId === player.id
                    ? intl.formatMessage({ id: "scoreboard.savingPoint" })
                    : savedPoint?.playerId === player.id &&
                      intl.formatMessage({ id: "scoreboard.pointSaved" })}
                </p>
              )}
              {canScore && (
                <button
                  type="button"
                  className="action mt-auto w-full max-w-36"
                  aria-label={intl.formatMessage(
                    { id: "scoreboard.addPointAria" },
                    { name },
                  )}
                  onClick={() => {
                    if (
                      !point.isPending &&
                      !abandon.isPending &&
                      !correctionBusy &&
                      !retryAction
                    ) {
                      point.mutate({
                        playerId: player.id,
                        actionId: crypto.randomUUID(),
                        modeVersion: game.modeVersion,
                      });
                    }
                  }}
                  disabled={
                    gameWritePending || correctionBusy || Boolean(retryAction)
                  }
                >
                  +1
                </button>
              )}
            </div>
          );
        })}
      </div>
      {(isOperatorScoring || courtside) && live && (
        <div className="flex justify-center">
          <button
            type="button"
            className="min-h-10 rounded-full border px-4 text-sm font-medium hover:bg-secondary focus-visible:outline-2"
            onClick={() => setSwappedSides((current) => !current)}
          >
            {intl.formatMessage({ id: "scoreboard.swapSides" })}
          </button>
        </div>
      )}
      {(gameOrganizer || (twoWatch && participant)) &&
        (game.historyVersion !== undefined || game.history) && (
          <div className="mx-auto grid w-full max-w-sm grid-cols-2 gap-2">
            {(["undo", "redo"] as const).map((direction) => {
              const target = canCorrect ? correction.target(direction) : null;
              const actionLabel = intl.formatMessage({
                id:
                  direction === "undo" ? "scoreboard.undo" : "scoreboard.redo",
              });
              const targetLabel = target
                ? formatCorrectionTargetLabel(intl, target)
                : undefined;
              return (
                <button
                  type="button"
                  key={direction}
                  className="flex min-h-14 min-w-0 flex-col items-center justify-center rounded-md border border-input px-2 py-2 text-sm leading-5 font-medium hover:bg-secondary disabled:border-border disabled:opacity-50"
                  aria-label={
                    targetLabel
                      ? intl.formatMessage(
                          { id: "scoreboard.actionWithTarget" },
                          { action: actionLabel, target: targetLabel },
                        )
                      : actionLabel
                  }
                  title={targetLabel}
                  disabled={
                    !target ||
                    gameWritePending ||
                    correctionBusy ||
                    Boolean(retryAction)
                  }
                  onClick={() => correction.correct(direction)}
                >
                  {actionLabel}
                  <span className="flex h-8 w-full items-center justify-center text-xs leading-4 text-muted-foreground">
                    <span className="line-clamp-2 wrap-anywhere">
                      {targetLabel}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      <div role="status" className="wrap-anywhere font-semibold">
        <span className={game.tied ? undefined : "sr-only"}>
          {gameResult(competition, game, intl)}
        </span>
        <span className="sr-only">
          {intl.formatMessage(
            { id: "scoreboard.scoreAnnouncement" },
            {
              first: game.players[0]?.score ?? 0,
              second: game.players[1]?.score ?? 0,
            },
          )}
        </span>
        {pendingPoint && (
          <span className="sr-only">
            {" "}
            {intl.formatMessage(
              { id: "scoreboard.savingPointSr" },
              { name: displayName(competition, pendingPoint.playerId, intl) },
            )}
          </span>
        )}
        {savedPoint && (
          <span className="sr-only">
            {" "}
            {intl.formatMessage(
              { id: "scoreboard.pointSavedSr" },
              { name: displayName(competition, savedPoint.playerId, intl) },
            )}
          </span>
        )}
        {correction.pending && (
          <span className="ml-2 text-sm font-normal text-muted-foreground">
            {intl.formatMessage({ id: "scoreboard.savingCorrection" })}
          </span>
        )}
        {switchHands && (
          <p className="rounded-md bg-[var(--uchiva-live)] px-3 py-2 text-center text-[var(--uchiva-live-text)]">
            {intl.formatMessage({ id: "scoreboard.switchHands" })}
          </p>
        )}
      </div>
      {point.error && (
        <RequestError
          error={point.error}
          {...(retryAction && {
            retry: () => point.mutate(retryAction),
            retryLabel: intl.formatMessage(
              { id: "scoreboard.retryPoint" },
              { name: displayName(competition, retryAction.playerId, intl) },
            ),
          })}
        />
      )}
      {!gameOrganizer && newScorerId === game.creatorId && (
        <p
          role="status"
          className="rounded-md border px-3 py-2 text-center font-medium wrap-anywhere"
        >
          {intl.formatMessage(
            { id: "scoreboard.nowScoring" },
            { name: displayName(competition, game.creatorId, intl) },
          )}
        </p>
      )}
      {canTakeOver && (
        <div className="flex flex-col items-center gap-2">
          {newScorerId !== game.creatorId && (
            <p className="text-sm text-muted-foreground wrap-anywhere">
              {intl.formatMessage(
                { id: "scoreboard.isScoringGame" },
                { name: displayName(competition, game.creatorId, intl) },
              )}
            </p>
          )}
          <button
            type="button"
            className="min-h-11 rounded-md border px-3 font-medium hover:bg-secondary focus-visible:outline-2 disabled:opacity-50"
            disabled={gameWritePending}
            onClick={() => {
              if (!takeOver.isPending) takeOver.mutate();
            }}
          >
            {intl.formatMessage({
              id: takeOver.isPending
                ? "scoreboard.takingOver"
                : "scoreboard.takeOverScoring",
            })}
          </button>
        </div>
      )}
      {takeOver.error && <RequestError error={takeOver.error} />}
      {live &&
        (canSwitchMode ||
          twoWatch ||
          courtside ||
          game.modeVersion !== undefined) && (
          <div className="flex flex-col items-center gap-2">
            <p className="text-sm text-muted-foreground" role="status">
              {intl.formatMessage({
                id: twoWatch
                  ? "scoreboard.mode.twoWatch"
                  : courtside
                    ? "scoreboard.mode.courtside"
                    : "scoreboard.mode.single",
              })}
            </p>
            {canSwitchMode && (
              <div className="flex flex-wrap justify-center gap-2">
                {canSwitchTwoWatch && (
                  <button
                    type="button"
                    className="min-h-11 rounded-md border px-3 hover:bg-secondary"
                    disabled={gameWritePending || correction.pending}
                    onClick={() =>
                      submitScoringMode(twoWatch ? "single" : "two-watch")
                    }
                  >
                    {intl.formatMessage({
                      id: twoWatch
                        ? "scoreboard.switchToSingle"
                        : "scoreboard.enableTwoWatch",
                    })}
                  </button>
                )}
                <button
                  type="button"
                  className="min-h-11 rounded-md border px-3 hover:bg-secondary"
                  disabled={gameWritePending || correction.pending}
                  onClick={() =>
                    submitScoringMode(courtside ? "single" : "courtside")
                  }
                >
                  {intl.formatMessage({
                    id: courtside
                      ? "scoreboard.switchToSingle"
                      : "scoreboard.switchToCourtside",
                  })}
                </button>
              </div>
            )}
            {modeChange.data?.scoringMode === "single" &&
              modeChange.data.modeVersion === game.modeVersion && (
                <p className="text-sm" role="status">
                  {intl.formatMessage({ id: "scoreboard.checkPendingRally" })}
                </p>
              )}
            {modeChange.error && <RequestError error={modeChange.error} />}
          </div>
        )}
      {correction.error && <RequestError error={correction.error} />}
      {canCorrect && correction.retry && (
        <button
          type="button"
          className="action"
          disabled={gameWritePending || correction.pending}
          onClick={correction.retry.submit}
        >
          {intl.formatMessage(
            { id: "scoreboard.retryCorrection" },
            {
              label: formatCorrectionTargetLabel(intl, correction.retry.target),
            },
          )}
        </button>
      )}
      {canAbandon && (
        <div className="flex justify-center">
          <button
            type="button"
            className="min-h-11 rounded-md px-3 font-medium text-destructive hover:bg-secondary focus-visible:outline-2 disabled:opacity-50"
            disabled={gameWritePending || correctionBusy}
            onClick={() => confirmAbandon.current?.showModal()}
          >
            {intl.formatMessage({ id: "scoreboard.abandonGame" })}
          </button>
        </div>
      )}
      <dialog
        ref={confirmAbandon}
        aria-labelledby="abandon-game-title"
        className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border bg-card p-5 text-card-foreground backdrop:bg-black/50"
        onCancel={(event) => {
          if (abandon.isPending) event.preventDefault();
        }}
      >
        <h2 id="abandon-game-title" className="text-lg font-semibold">
          {intl.formatMessage({ id: "scoreboard.abandonDialogTitle" })}
        </h2>
        <p className="my-3">
          {intl.formatMessage({ id: "scoreboard.abandonDialogBody" })}
        </p>
        {abandon.error && <RequestError error={abandon.error} />}
        <div className="flex flex-wrap justify-center gap-2">
          <button
            type="button"
            className="min-h-11 rounded-md border px-4"
            disabled={abandon.isPending}
            onClick={() => confirmAbandon.current?.close()}
          >
            {intl.formatMessage({ id: "scoreboard.keepPlaying" })}
          </button>
          <button
            type="button"
            className="action"
            disabled={gameWritePending || correctionBusy || !canAbandon}
            onClick={() => abandon.mutate()}
          >
            {intl.formatMessage({
              id: abandon.isPending
                ? "scoreboard.abandoning"
                : "scoreboard.abandonGame",
            })}
          </button>
        </div>
      </dialog>
      {rematch.error && <RequestError error={rematch.error} />}
      {finish.error && <RequestError error={finish.error} />}
      {game.status === "finished" && (
        <div className="flex flex-col items-center gap-2">
          {finishVersion !== undefined && (
            <button
              type="button"
              className="action"
              disabled={gameWritePending || correctionBusy}
              onClick={() =>
                finish.mutate(finishVersion, {
                  onSuccess: () =>
                    navigate(competitionHref(competition.id), {
                      replace: true,
                    }),
                })
              }
            >
              {intl.formatMessage({
                id: finish.isPending
                  ? "scoreboard.finishing"
                  : "scoreboard.finish",
              })}
            </button>
          )}
          {canRematch && (
            <button
              type="button"
              className="action"
              disabled={gameWritePending || correctionBusy}
              onClick={() => {
                if (!rematch.isPending) {
                  const previous = rematch.variables;
                  const action =
                    previous?.source === game.id &&
                    previous.expectedHistoryVersion === game.historyVersion
                      ? previous
                      : {
                          source: game.id,
                          actionId: crypto.randomUUID(),
                          expectedHistoryVersion: game.historyVersion,
                        };
                  rematch.mutate(action, {
                    onSuccess: (created) =>
                      navigate(competitionGameHref(competition.id, created.id)),
                  });
                }
              }}
            >
              {intl.formatMessage({
                id: rematch.isPending
                  ? "scoreboard.startingRematch"
                  : "scoreboard.rematch",
              })}
            </button>
          )}
          <button
            type="button"
            className="min-h-11 rounded-md border px-4 font-medium hover:bg-secondary"
            disabled={rematch.isPending}
            onClick={() => navigate(competitionHref(competition.id))}
          >
            {intl.formatMessage({ id: "scoreboard.exitGame" })}
          </button>
        </div>
      )}
      <details
        className="border-t pt-2"
        open={showHistory}
        onToggle={(event) => setShowHistory(event.currentTarget.open)}
      >
        <summary className="min-h-11 cursor-pointer py-3 font-semibold">
          {intl.formatMessage({ id: "history.heading" })}
        </summary>
        {showHistory && (
          <GameHistory
            competition={competition}
            game={game}
            viewerId={playerId}
            refresh={refresh}
          />
        )}
      </details>
    </section>
  );
}

export function CompetitionScoreboard({ playerId }: { playerId: string }) {
  const intl = useIntl();
  const { id = "", gameId } = useParams();
  return (
    <CompetitionView
      viewerId={playerId}
      backTo={competitionHref(id)}
      backLabel={intl.formatMessage({ id: "competitions.backToOne" })}
      showHeaderRefresh={false}
      refreshEnded
    >
      {(competition, refresh, refreshing) => {
        const game = competition.games.find((item) => item.id === gameId);
        return (
          <>
            {game ? (
              <Scoreboard
                key={`${playerId}:${game.id}`}
                competition={competition}
                game={game}
                playerId={playerId}
                refresh={refresh}
                refreshing={refreshing}
              />
            ) : (
              <p role="alert">
                {intl.formatMessage({ id: "scoreboard.gameNotFound" })}
              </p>
            )}
          </>
        );
      }}
    </CompetitionView>
  );
}
