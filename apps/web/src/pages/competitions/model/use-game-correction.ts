import {
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import {
  applyCompetitionWrite,
  type CompetitionGame,
  type CorrectionAction,
  type CorrectionDirection,
  type CorrectionTarget,
  competitionQuery,
  correctGame,
  refreshCompetition,
} from "@/entities/competition";
import { currentPlayerQuery } from "@/entities/player";
import { ApiError } from "@/shared/api/request";

type Correction = {
  direction: CorrectionDirection;
  action: CorrectionAction;
  target: CorrectionTarget;
};

export function useGameCorrection(
  competitionId: string,
  game: CompetitionGame,
  viewerId: string,
) {
  const client = useQueryClient();
  const mutationKey = ["game-correction", viewerId, competitionId, game.id];
  const { queryKey } = competitionQuery(competitionId, viewerId);
  const isCurrentViewer = () =>
    client.getQueryData(currentPlayerQuery.queryKey)?.player?.id === viewerId;
  const mutation = useMutation({
    mutationKey,
    mutationFn: ({ direction, action }: Correction) => {
      if (!isCurrentViewer())
        throw new ApiError(
          "Sign in again to continue.",
          401,
          "SIGN_IN_AGAIN_REQUIRED",
        );
      return correctGame(competitionId, game.id, direction, action);
    },
    retry: false,
    onSuccess: async (saved) => {
      if (isCurrentViewer())
        await applyCompetitionWrite(client, competitionId, viewerId, saved);
    },
    onError: async () => {
      if (!isCurrentViewer()) return;
      await client.cancelQueries({ queryKey, exact: true });
      if (isCurrentViewer())
        await refreshCompetition(client, competitionId, viewerId).catch(
          () => undefined,
        );
    },
  });
  const last = useMutationState({
    filters: { mutationKey, exact: true },
    select: ({ state }) => ({
      status: state.status,
      error: state.error,
      correction: state.variables as Correction,
    }),
  }).at(-1);
  const error = last?.status === "error" ? last.error : null;
  const retry =
    last &&
    error &&
    (!(error instanceof ApiError) || error.status < 400 || error.status >= 500)
      ? last.correction
      : undefined;
  const rejectedTarget =
    error instanceof ApiError &&
    (error.code === "STALE_GAME_HISTORY" ||
      error.code === "GAME_HISTORY_LOCKED") &&
    last?.correction.action.expectedSequence === game.history?.version;

  function submit(correction: Correction) {
    if (!client.isMutating({ mutationKey, exact: true }))
      mutation.mutate(correction);
  }

  return {
    error,
    pending: mutation.isPending || last?.status === "pending",
    retry: retry
      ? { target: retry.target, submit: () => submit(retry) }
      : undefined,
    target: (direction: CorrectionDirection) =>
      rejectedTarget ? null : game.history?.[direction],
    correct(direction: CorrectionDirection) {
      const history = game.history;
      const target = history?.[direction];
      if (!history || !target || rejectedTarget || retry) return;
      submit({
        direction,
        target,
        action: {
          actionId: crypto.randomUUID(),
          expectedSequence: history.version,
          targetId: target.targetId,
          modeVersion: game.modeVersion,
        },
      });
    },
  };
}
