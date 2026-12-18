import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  competitionDetailKey,
  competitionsQuery,
} from "@/entities/competition";
import {
  Avatar,
  currentPlayerQuery,
  friendshipsQuery,
  type Profile,
  type ProfileUpdate,
  playersQuery,
  saveAvatar,
  updateFriendship,
  updateProfile,
} from "@/entities/player";
import { webSignedOut } from "@/shared/api/web-session";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { AvatarCrop } from "./avatar-crop";
import { ProfileEditor } from "./profile-editor";

export function PlayersPage({ profile }: { profile: Profile }) {
  const client = useQueryClient();
  const [photo, setPhoto] = useState<File>();
  const [editingPlayer, setEditingPlayer] = useState<string>();
  const editProfile = useMutation({
    mutationFn: ({ update }: { ownerId: string; update: ProfileUpdate }) =>
      updateProfile(update),
    onSuccess: async (saved, { ownerId }) => {
      const { queryKey } = currentPlayerQuery;
      const ownerIsCurrent = () =>
        !webSignedOut() &&
        client.getQueryData(queryKey)?.player?.id === ownerId;
      if (saved.player.id !== ownerId || !ownerIsCurrent()) return;
      await client.cancelQueries({ queryKey });
      if (!ownerIsCurrent()) return;
      client.setQueryData(queryKey, saved);
      setEditingPlayer(undefined);
      await Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({ queryKey: playersQuery.queryKey }),
        client.invalidateQueries({ queryKey: competitionsQuery.queryKey }),
        client.invalidateQueries({ queryKey: competitionDetailKey }),
      ]);
    },
  });
  const avatar = useMutation({
    mutationFn: saveAvatar,
    onSuccess: async (saved) => {
      setPhoto(undefined);
      client.setQueryData(currentPlayerQuery.queryKey, saved);
      await client.invalidateQueries();
    },
  });
  const players = useQuery(playersQuery);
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
      void client.invalidateQueries({ queryKey });
    },
  });
  const relationships = new Map(
    friendships.data?.relationships.map(({ playerId, status }) => [
      playerId,
      status,
    ]),
  );
  const otherPlayers = players.data?.players.filter(
    (player) => player.id !== profile.id,
  );
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">Players</h1>
      <section className="panel space-y-3" aria-label="Your profile">
        <h2 className="flex items-center gap-2 font-semibold wrap-anywhere">
          <Avatar player={profile} /> {profile.displayName}
        </h2>
        {editingPlayer === profile.id ? (
          <ProfileEditor
            key={profile.id}
            profile={profile}
            saving={editProfile.isPending}
            error={editProfile.error}
            save={(update) =>
              editProfile.mutate({ ownerId: profile.id, update })
            }
            cancel={() => setEditingPlayer(undefined)}
          />
        ) : photo ? (
          <AvatarCrop
            file={photo}
            saving={avatar.isPending}
            save={avatar.mutate}
            cancel={() => {
              setPhoto(undefined);
              avatar.reset();
            }}
          />
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <button
              type="button"
              className="action"
              disabled={avatar.isPending}
              onClick={() => {
                editProfile.reset();
                setEditingPlayer(profile.id);
              }}
            >
              Edit profile
            </button>
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-input px-3 font-medium hover:bg-secondary focus-within:outline-2">
              Choose profile photo
              <input
                className="sr-only"
                type="file"
                accept="image/*"
                disabled={avatar.isPending}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (file) {
                    avatar.reset();
                    setPhoto(file);
                  }
                }}
              />
            </label>
            {profile.avatarUrl && (
              <button
                type="button"
                className="min-h-11 rounded-md px-3 font-medium text-destructive hover:bg-secondary"
                disabled={avatar.isPending}
                onClick={() => avatar.mutate(null)}
              >
                Remove photo
              </button>
            )}
          </div>
        )}
        {avatar.isPending && <Loading>Saving photo…</Loading>}
        {avatar.error && <RequestError error={avatar.error} />}
        <a
          href="/delete-account"
          className="text-sm text-destructive underline underline-offset-4"
        >
          Delete account
        </a>
      </section>
      {friendships.isError && (
        <RequestError
          error={friendships.error}
          retry={() => void friendships.refetch()}
        />
      )}
      {friendship.error && <RequestError error={friendship.error} />}
      {players.isPending ? (
        <Loading>Loading players…</Loading>
      ) : players.isError ? (
        <RequestError
          error={players.error}
          retry={() => void players.refetch()}
        />
      ) : !otherPlayers?.length ? (
        <p className="panel text-muted-foreground">No other players yet.</p>
      ) : (
        <ul className="panel divide-y py-0">
          {otherPlayers.map((player) => {
            const status = relationships.get(player.id);
            const incoming = status === "incoming";
            return (
              <li
                key={player.id}
                className="flex min-h-16 flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
                  <Avatar player={player} /> {player.displayName}
                </span>
                {friendships.isSuccess &&
                  (status === "friends" || status === "outgoing" ? (
                    <span className="text-sm text-muted-foreground">
                      {status === "friends" ? "Friends" : "Request sent"}
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="min-h-11 rounded-md border px-3 text-sm font-medium hover:bg-secondary disabled:opacity-50"
                      aria-label={
                        incoming
                          ? `Accept friend request from ${player.displayName}`
                          : `Send friend request to ${player.displayName}`
                      }
                      onClick={() =>
                        friendship.mutate({
                          playerId: player.id,
                          action: incoming ? "accept" : "request",
                        })
                      }
                      disabled={friendship.isPending}
                    >
                      {incoming ? "Accept request" : "Add friend"}
                    </button>
                  ))}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
