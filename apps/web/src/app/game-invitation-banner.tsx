import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { useNavigate } from "react-router";
import {
  competitionGameHref,
  refreshCompetition,
} from "@/entities/competition";
import {
  acknowledgeGameInvitation,
  type GameInvitation,
  gameInvitationsQuery,
} from "@/entities/game-invitation";
import { ApiError } from "@/shared/api/request";
import { RequestError } from "@/shared/ui/request-state";

export function GameInvitationBanner({ viewerId }: { viewerId: string }) {
  const intl = useIntl();
  const client = useQueryClient();
  const navigate = useNavigate();
  const options = gameInvitationsQuery(viewerId);
  const query = useQuery(options);
  const invitation = query.data?.invitations[0];
  const acknowledge = useMutation({
    mutationFn: acknowledgeGameInvitation,
    onSuccess: async (_, id) => {
      await client.cancelQueries({ queryKey: options.queryKey, exact: true });
      client.setQueryData(
        options.queryKey,
        (current) =>
          current && {
            invitations: current.invitations.filter((item) => item.id !== id),
          },
      );
      await client.invalidateQueries({
        queryKey: options.queryKey,
        exact: true,
      });
    },
  });
  const open = useMutation({
    mutationFn: async (target: GameInvitation) => {
      const competition = await refreshCompetition(
        client,
        target.competitionId,
        viewerId,
      );
      if (!competition.games.some(({ id }) => id === target.gameId))
        throw new ApiError(
          "This game could not be opened. Try again.",
          404,
          "INVITATION_OPEN_FAILED",
        );
      return target;
    },
  });

  if (!invitation) return null;
  const error =
    (open.variables?.id === invitation.id && open.error) ||
    (acknowledge.variables === invitation.id && acknowledge.error);
  const busy = open.isPending || acknowledge.isPending;
  return (
    <aside
      aria-label={intl.formatMessage({ id: "invitation.aria" })}
      className="panel mb-4 flex flex-wrap items-center justify-between gap-3"
    >
      <p className="min-w-0 wrap-anywhere" role="status">
        {intl.formatMessage(
          { id: "invitation.message" },
          { competition: <strong>{invitation.competitionName}</strong> },
        )}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="action"
          disabled={busy}
          onClick={() =>
            open.mutate(invitation, {
              onSuccess: (target) => {
                navigate(
                  competitionGameHref(target.competitionId, target.gameId),
                );
                acknowledge.mutate(target.id);
              },
            })
          }
        >
          {intl.formatMessage({ id: "invitation.open" })}
        </button>
        <button
          type="button"
          className="min-h-11 rounded-md border px-3 hover:bg-secondary"
          disabled={busy}
          onClick={() => acknowledge.mutate(invitation.id)}
        >
          {intl.formatMessage({ id: "invitation.dismiss" })}
        </button>
      </div>
      {error && <RequestError error={error} />}
    </aside>
  );
}
