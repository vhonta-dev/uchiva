import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useIntl } from "react-intl";
import {
  FriendAchievementsDialog,
  SelfAchievementsSection,
} from "@/entities/achievement";
import {
  competitionDetailKey,
  competitionsQuery,
} from "@/entities/competition";
import {
  Avatar,
  avatarQuery,
  currentPlayerQuery,
  friendshipsQuery,
  type Player,
  PlayerSearch,
  type Profile,
  type ProfileUpdate,
  type Relationship,
  saveAvatar,
  updateFriendship,
  updateProfile,
  usePlayerSearch,
} from "@/entities/player";
import { webSignedOut } from "@/shared/api/web-session";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { AvatarCrop } from "./avatar-crop";
import { ProfileEditor } from "./profile-editor";

export function PlayersPage({ profile }: { profile: Profile }) {
  const intl = useIntl();
  const client = useQueryClient();
  const [photo, setPhoto] = useState<File>();
  const [editingPlayer, setEditingPlayer] = useState<string>();
  const [viewingFriend, setViewingFriend] = useState<Player | null>(null);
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
        client.invalidateQueries({ queryKey: ["player-search"] }),
        client.invalidateQueries({ queryKey: competitionsQuery.queryKey }),
        client.invalidateQueries({ queryKey: competitionDetailKey }),
      ]);
    },
  });
  const selfPhoto = useQuery(avatarQuery(profile.id, profile.id));
  const avatar = useMutation({
    mutationFn: saveAvatar,
    onSuccess: async (saved) => {
      if (
        webSignedOut() ||
        client.getQueryData(currentPlayerQuery.queryKey)?.player?.id !==
          saved.player.id
      )
        return;
      setPhoto(undefined);
      client.setQueryData(currentPlayerQuery.queryKey, saved);
      await client.invalidateQueries({
        queryKey: ["avatar", saved.player.id, saved.player.id],
      });
    },
  });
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
    return (
      <li
        key={player.id}
        className="flex min-h-16 flex-wrap items-center justify-between gap-2 py-2"
      >
        <span className="flex min-w-0 items-center gap-2 wrap-anywhere">
          <Avatar player={player} /> {player.displayName}
        </span>
        {status === "friends" ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">
              {intl.formatMessage({ id: "players.status.friends" })}
            </span>
            <button
              type="button"
              className="min-h-11 rounded-md border px-3 text-sm font-medium hover:bg-secondary"
              aria-label={intl.formatMessage(
                { id: "achievements.friend.viewButtonAria" },
                { name: player.displayName },
              )}
              onClick={() => setViewingFriend(player)}
            >
              {intl.formatMessage({ id: "achievements.friend.viewButton" })}
            </button>
          </div>
        ) : status === "outgoing" ? (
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
      <section
        className="panel space-y-3"
        aria-label={intl.formatMessage({ id: "players.yourProfileAria" })}
      >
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
              {intl.formatMessage({ id: "players.editProfile" })}
            </button>
            <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-input px-3 font-medium hover:bg-secondary focus-within:outline-2">
              {intl.formatMessage({ id: "players.choosePhoto" })}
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
            {selfPhoto.isSuccess && (
              <button
                type="button"
                className="min-h-11 rounded-md px-3 font-medium text-destructive hover:bg-secondary"
                disabled={avatar.isPending}
                onClick={() => avatar.mutate(null)}
              >
                {intl.formatMessage({ id: "players.removePhoto" })}
              </button>
            )}
          </div>
        )}
        {avatar.isPending && (
          <Loading>{intl.formatMessage({ id: "players.savingPhoto" })}</Loading>
        )}
        {avatar.error && <RequestError error={avatar.error} />}
        <a
          href="/delete-account"
          className="text-sm text-destructive underline underline-offset-4"
        >
          {intl.formatMessage({ id: "app.deleteAccount" })}
        </a>
      </section>
      <SelfAchievementsSection viewerId={profile.id} />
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
      <FriendAchievementsDialog
        viewerId={profile.id}
        friend={viewingFriend}
        onOpenChange={(open) => {
          if (!open) setViewingFriend(null);
        }}
      />
    </section>
  );
}
