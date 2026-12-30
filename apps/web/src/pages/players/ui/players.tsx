import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { Link } from "react-router";
import {
  Avatar,
  friendshipsQuery,
  type Player,
  PlayerSearch,
  type Profile,
  type Relationship,
  updateFriendship,
  usePlayerSearch,
} from "@/entities/player";
import { Loading, RequestError } from "@/shared/ui/request-state";

export function PlayersPage({ profile }: { profile: Profile }) {
  const intl = useIntl();
  const client = useQueryClient();
  const search = usePlayerSearch(profile.id);
  const friendshipOptions = friendshipsQuery(profile.id);
  const friendships = useQuery(friendshipOptions);
  const friendship = useMutation({
    mutationFn: updateFriendship,
    onSuccess: async (saved) => {
      const { queryKey } = friendshipOptions;
      await client.cancelQueries({ queryKey });
      client.setQueryData(queryKey, (current) => ({
        relationships: [
          ...(current?.relationships ?? []).filter(
            ({ playerId }) => playerId !== saved.playerId,
          ),
          saved,
        ],
      }));
      await Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({
          queryKey: ["avatar", profile.id, saved.playerId],
        }),
      ]);
    },
  });
  const relationships = friendships.isSuccess
    ? friendships.data.relationships
    : [];
  const relatedIds = new Set(relationships.map(({ playerId }) => playerId));

  function playerRow(player: Player, status?: Relationship["status"]) {
    const incoming = status === "incoming";
    if (status === "friends") {
      return (
        <li key={player.id}>
          <Link
            to={`/stats?opponent=${encodeURIComponent(player.id)}`}
            className="flex min-h-16 flex-wrap items-center justify-between gap-2 py-2 transition-colors hover:bg-secondary/60"
          >
            <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
              <Avatar player={player} /> {player.displayName}
            </span>
            <span className="text-sm text-muted-foreground">
              {intl.formatMessage({ id: "players.status.friends" })}
            </span>
          </Link>
        </li>
      );
    }
    return (
      <li
        key={player.id}
        className="flex min-h-16 flex-wrap items-center justify-between gap-2 py-2"
      >
        <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
          <Avatar player={player} /> {player.displayName}
        </span>
        {status === "outgoing" ? (
          <span className="text-sm text-muted-foreground">
            {intl.formatMessage({ id: "players.status.requestSent" })}
          </span>
        ) : (
          <button
            type="button"
            className="min-h-11 rounded-md border px-3 text-sm font-medium hover:bg-secondary disabled:opacity-50"
            aria-label={intl.formatMessage(
              {
                id: incoming
                  ? "players.acceptRequestAria"
                  : "players.addFriendAria",
              },
              { name: player.displayName },
            )}
            onClick={() =>
              friendship.mutate({
                playerId: player.id,
                action: incoming ? "accept" : "request",
              })
            }
            disabled={friendship.isPending}
          >
            {intl.formatMessage({
              id: incoming ? "players.acceptRequest" : "players.addFriend",
            })}
          </button>
        )}
      </li>
    );
  }
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">
        {intl.formatMessage({ id: "players.heading" })}
      </h1>
      {friendships.isError && (
        <RequestError
          error={friendships.error}
          retry={() => void friendships.refetch()}
        />
      )}
      {friendship.error && <RequestError error={friendship.error} />}
      <section className="panel space-y-3">
        <h2 className="font-semibold">
          {intl.formatMessage({ id: "players.relationshipsHeading" })}
        </h2>
        {friendships.isPending && (
          <Loading>
            {intl.formatMessage({ id: "players.loadingRelationships" })}
          </Loading>
        )}
        {friendships.isSuccess && relationships.length === 0 && (
          <p className="text-muted-foreground">
            {intl.formatMessage({ id: "players.noRelationships" })}
          </p>
        )}
        <ul className="divide-y">
          {relationships.map(({ playerId, displayName, status }) =>
            playerRow({ id: playerId, displayName }, status),
          )}
        </ul>
      </section>
      <section className="panel space-y-3">
        <PlayerSearch search={search} />
        {search.players.length > 0 &&
          search.players.every(({ id }) => relatedIds.has(id)) && (
            <p role="status" className="text-sm text-muted-foreground">
              {intl.formatMessage({ id: "players.matchingInRelationships" })}
            </p>
          )}
        <ul className="divide-y">
          {search.players
            .filter(({ id }) => !relatedIds.has(id))
            .map((player) => playerRow(player))}
        </ul>
      </section>
    </section>
  );
}
