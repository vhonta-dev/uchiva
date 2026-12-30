import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "radix-ui";
import { useState } from "react";
import { useIntl } from "react-intl";
import { Link } from "react-router";
import {
  competitionDetailKey,
  competitionsQuery,
} from "@/entities/competition";
import {
  Avatar,
  avatarQuery,
  currentPlayerQuery,
  friendshipsQuery,
  type Profile,
  type ProfileUpdate,
  saveAvatar,
  updateProfile,
} from "@/entities/player";
import {
  needsHomeScreenInstall,
  pushSupported,
  SwitchHandsAlerts,
} from "@/entities/push-subscription";
import { webSignedOut } from "@/shared/api/web-session";
import { formatPercent, LanguagePicker } from "@/shared/i18n";
import { Icon } from "@/shared/ui/icon";
import { Loading, RequestError } from "@/shared/ui/request-state";
import { statsSummaryQuery } from "../api/stats-summary.queries";
import { AvatarCrop } from "./avatar-crop";
import { ProfileEditor } from "./profile-editor";

export function ProfilePage({
  profile,
  owner,
  signOut,
}: {
  profile: Profile;
  owner: boolean;
  signOut: (() => void) | undefined;
}) {
  const intl = useIntl();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [photo, setPhoto] = useState<File>();
  const showAlerts = needsHomeScreenInstall() || pushSupported();

  const summary = useQuery(statsSummaryQuery(profile.id));
  const friendships = useQuery(friendshipsQuery(profile.id));
  const selfPhoto = useQuery(avatarQuery(profile.id, profile.id));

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
      setEditing(false);
      await Promise.all([
        client.invalidateQueries({ queryKey }),
        client.invalidateQueries({ queryKey: ["player-search"] }),
        client.invalidateQueries({ queryKey: competitionsQuery.queryKey }),
        client.invalidateQueries({ queryKey: competitionDetailKey }),
      ]);
    },
  });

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

  const acceptedFriends = friendships.isSuccess
    ? friendships.data.relationships
        .filter(({ status }) => status === "friends")
        .sort((a, b) => a.displayName.localeCompare(b.displayName))
    : [];
  const previewFriends = acceptedFriends.slice(0, 2);
  const remainingFriends = acceptedFriends.slice(2);

  function openEdit() {
    editProfile.reset();
    avatar.reset();
    setPhoto(undefined);
    setEditing(true);
  }

  function closeEdit() {
    setPhoto(undefined);
    setEditing(false);
    editProfile.reset();
    avatar.reset();
  }

  const streakText = !summary.data?.currentStreak
    ? "—"
    : intl.formatMessage(
        {
          id:
            summary.data.currentStreak.outcome === "win"
              ? "profile.streakWins"
              : "profile.streakLosses",
        },
        { count: summary.data.currentStreak.count },
      );

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
          {intl.formatMessage({ id: "profile.heading" })}
        </h1>
        <button
          type="button"
          className="min-h-11 rounded-md px-3 text-sm font-semibold text-[var(--uchiva-action)] hover:bg-secondary"
          onClick={editing ? closeEdit : openEdit}
        >
          {intl.formatMessage({ id: editing ? "app.cancel" : "profile.edit" })}
        </button>
      </div>

      {editing ? (
        <section
          className="panel space-y-4"
          aria-label={intl.formatMessage({ id: "players.yourProfileAria" })}
        >
          <div className="flex items-center gap-3">
            <Avatar
              player={profile}
              size="lg"
              className="bg-[var(--uchiva-player-0)] text-[var(--uchiva-chart-first)]"
            />
            <div className="min-w-0">
              <h2 className="truncate font-semibold">{profile.displayName}</h2>
              <p className="text-sm text-muted-foreground">
                {intl.formatMessage({ id: "profile.sportLabel" })}
              </p>
            </div>
          </div>

          {photo ? (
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
            <>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-input px-3 text-sm font-medium hover:bg-secondary focus-within:outline-2">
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
                    className="min-h-11 rounded-md px-3 text-sm font-medium text-destructive hover:bg-secondary"
                    disabled={avatar.isPending}
                    onClick={() => avatar.mutate(null)}
                  >
                    {intl.formatMessage({ id: "players.removePhoto" })}
                  </button>
                )}
              </div>
              {avatar.isPending && (
                <Loading>
                  {intl.formatMessage({ id: "players.savingPhoto" })}
                </Loading>
              )}
              {avatar.error && <RequestError error={avatar.error} />}
              <ProfileEditor
                key={profile.id}
                profile={profile}
                saving={editProfile.isPending}
                error={editProfile.error}
                save={(update) =>
                  editProfile.mutate({ ownerId: profile.id, update })
                }
                cancel={closeEdit}
              />
            </>
          )}
        </section>
      ) : (
        <button
          type="button"
          className="panel flex w-full items-center gap-3.5 text-left transition-colors hover:bg-secondary/60"
          aria-label={intl.formatMessage({ id: "players.editProfile" })}
          onClick={openEdit}
        >
          <Avatar
            player={profile}
            size="lg"
            className="bg-[var(--uchiva-player-0)] text-[var(--uchiva-chart-first)]"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-semibold">
              {profile.displayName}
            </span>
            <span className="block text-sm text-muted-foreground">
              {intl.formatMessage({ id: "profile.sportLabel" })}
            </span>
          </span>
          <Icon
            name="chevron"
            className="size-5 shrink-0 text-muted-foreground"
          />
        </button>
      )}

      <section className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold text-muted-foreground">
            {intl.formatMessage({ id: "profile.statsHeading" })}
          </h2>
          <Link
            to="/stats"
            className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--uchiva-action)] hover:underline"
          >
            {intl.formatMessage({ id: "profile.headToHead" })}
            <Icon name="chevron" className="size-4" />
          </Link>
        </div>

        <div className="panel space-y-0 p-0 overflow-hidden">
          {summary.isPending ? (
            <div className="p-4">
              <Loading>
                {intl.formatMessage({ id: "profile.loadingStats" })}
              </Loading>
            </div>
          ) : summary.isError && !summary.data ? (
            <div className="p-4">
              <RequestError
                error={summary.error}
                retry={() => void summary.refetch()}
              />
            </div>
          ) : (
            <>
              {summary.isRefetchError && (
                <div className="p-4 pb-0">
                  <RequestError
                    error={summary.error}
                    retry={() => void summary.refetch()}
                  />
                </div>
              )}
              <div className="grid grid-cols-3 divide-x divide-border py-4 text-center">
                <div className="px-2">
                  <p className="text-2xl font-bold tabular-nums">
                    {summary.data.wins}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {intl.formatMessage({ id: "profile.wins" })}
                  </p>
                </div>
                <div className="px-2">
                  <p className="text-2xl font-bold tabular-nums">
                    {summary.data.losses}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {intl.formatMessage({ id: "profile.losses" })}
                  </p>
                </div>
                <div className="px-2">
                  <p className="text-2xl font-bold tabular-nums">
                    {summary.data.winRate !== null
                      ? formatPercent(intl, summary.data.winRate)
                      : "—"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {intl.formatMessage({ id: "profile.winRate" })}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm">
                <span className="text-muted-foreground">
                  {intl.formatMessage({ id: "stats.currentStreak" })}
                </span>
                <span className="font-semibold tabular-nums">{streakText}</span>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm">
                <span className="text-muted-foreground">
                  {intl.formatMessage({ id: "stats.recentForm" })}
                </span>
                {summary.data.recentForm.length > 0 ? (
                  <ol
                    className="flex flex-wrap justify-end gap-1.5"
                    aria-label={intl.formatMessage({
                      id: "stats.recentFormAria",
                    })}
                  >
                    {(["f1", "f2", "f3", "f4", "f5"] as const)
                      .slice(0, summary.data.recentForm.length)
                      .map((slot, position) => {
                        const outcome = summary.data.recentForm[position];
                        return (
                          <li
                            key={slot}
                            className={`grid size-7 place-items-center rounded-md text-xs font-bold ${
                              outcome === "W"
                                ? "bg-[var(--uchiva-open)] text-[var(--uchiva-open-text)]"
                                : "bg-[var(--uchiva-abandoned)] text-[var(--uchiva-abandoned-text)]"
                            }`}
                          >
                            <span className="sr-only">
                              {intl.formatMessage({
                                id:
                                  outcome === "W" ? "stats.win" : "stats.loss",
                              })}
                            </span>
                            <span aria-hidden="true">
                              {intl.formatMessage({
                                id:
                                  outcome === "W"
                                    ? "stats.winInitial"
                                    : "stats.lossInitial",
                              })}
                            </span>
                          </li>
                        );
                      })}
                  </ol>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </div>
            </>
          )}
        </div>
      </section>

      <section className="space-y-2.5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-base font-semibold text-muted-foreground">
            {intl.formatMessage({ id: "profile.friendsHeading" })}
          </h2>
          {friendships.isSuccess && acceptedFriends.length > 0 && (
            <Link
              to="/players"
              className="text-sm font-semibold text-[var(--uchiva-action)] hover:underline"
            >
              {intl.formatMessage(
                { id: "profile.seeAll" },
                { count: acceptedFriends.length },
              )}
            </Link>
          )}
        </div>

        <div className="panel p-0 overflow-hidden">
          {friendships.isPending ? (
            <div className="p-4">
              <Loading>
                {intl.formatMessage({ id: "players.loadingRelationships" })}
              </Loading>
            </div>
          ) : friendships.isError ? (
            <div className="p-4">
              <RequestError
                error={friendships.error}
                retry={() => void friendships.refetch()}
              />
            </div>
          ) : acceptedFriends.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <p className="text-sm text-muted-foreground">
                {intl.formatMessage({ id: "profile.noFriendsYet" })}
              </p>
              <Link
                to="/players"
                className="text-sm font-semibold text-[var(--uchiva-action)] hover:underline"
              >
                {intl.formatMessage({ id: "profile.findFriends" })}
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {previewFriends.map((friend) => (
                <li key={friend.playerId}>
                  <Link
                    to={`/stats?opponent=${encodeURIComponent(friend.playerId)}`}
                    className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-secondary/60"
                  >
                    <span className="flex min-w-0 items-center gap-3 wrap-anywhere">
                      <Avatar
                        player={{
                          id: friend.playerId,
                          displayName: friend.displayName,
                        }}
                      />
                      <span className="truncate font-medium">
                        {friend.displayName}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm text-muted-foreground">
                      {intl.formatMessage({ id: "players.status.friends" })}
                    </span>
                  </Link>
                </li>
              ))}
              {remainingFriends.length > 0 && (
                <li>
                  <Link
                    to="/players"
                    className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-sm text-muted-foreground transition-colors hover:bg-secondary/60"
                  >
                    <span className="flex -space-x-2">
                      {remainingFriends.slice(0, 3).map((friend) => (
                        <Avatar
                          key={friend.playerId}
                          size="sm"
                          className="ring-2 ring-card"
                          player={{
                            id: friend.playerId,
                            displayName: friend.displayName,
                          }}
                        />
                      ))}
                    </span>
                    <span>
                      {intl.formatMessage(
                        { id: "profile.otherFriends" },
                        { count: remainingFriends.length },
                      )}
                    </span>
                  </Link>
                </li>
              )}
            </ul>
          )}
        </div>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-semibold text-muted-foreground">
          {intl.formatMessage({ id: "profile.settingsHeading" })}
        </h2>
        <div className="panel divide-y divide-border overflow-hidden p-0">
          <div className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5">
            <span className="text-sm font-medium">
              {intl.formatMessage({ id: "language.label" })}
            </span>
            <LanguagePicker variant="pill" />
          </div>
          {showAlerts && (
            <div className="px-2 py-2">
              <SwitchHandsAlerts />
            </div>
          )}
          {owner && (
            <Link
              to="/admin/players"
              className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 text-sm font-medium transition-colors hover:bg-secondary/60"
            >
              <span>{intl.formatMessage({ id: "nav.admin" })}</span>
              <Icon
                name="chevron"
                className="size-4 shrink-0 text-muted-foreground"
              />
            </Link>
          )}
        </div>
      </section>

      <section className="space-y-2.5">
        <h2 className="text-base font-semibold text-muted-foreground">
          {intl.formatMessage({ id: "profile.accountHeading" })}
        </h2>
        <div className="panel divide-y divide-border overflow-hidden p-0">
          <a
            href="/privacy"
            className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 text-sm font-medium transition-colors hover:bg-secondary/60"
          >
            <span>{intl.formatMessage({ id: "app.privacyPolicy" })}</span>
            <Icon
              name="chevron"
              className="size-4 shrink-0 text-muted-foreground"
            />
          </a>
          <a
            href="/delete-account"
            className="flex min-h-14 items-center justify-between gap-3 px-4 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-secondary/60"
          >
            <span>{intl.formatMessage({ id: "app.deleteAccount" })}</span>
            <Icon
              name="chevron"
              className="size-4 shrink-0 text-muted-foreground"
            />
          </a>
        </div>
      </section>

      {signOut && (
        <div>
          <button
            type="button"
            className="panel flex min-h-14 w-full items-center justify-center text-sm font-semibold text-destructive transition-colors hover:bg-secondary/60"
            onClick={() => setConfirmSignOut(true)}
          >
            {intl.formatMessage({ id: "app.signOut" })}
          </button>
          <Dialog.Root open={confirmSignOut} onOpenChange={setConfirmSignOut}>
            <Dialog.Portal>
              <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
              <Dialog.Content className="fixed top-1/2 left-1/2 z-50 w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-2xl border bg-card p-5 text-card-foreground shadow-lg">
                <Dialog.Title className="text-lg font-semibold">
                  {intl.formatMessage({ id: "profile.signOutConfirmTitle" })}
                </Dialog.Title>
                <Dialog.Description className="text-sm text-muted-foreground">
                  {intl.formatMessage({ id: "profile.signOutConfirmBody" })}
                </Dialog.Description>
                <div className="flex justify-end gap-2">
                  <Dialog.Close asChild>
                    <button
                      type="button"
                      className="min-h-11 rounded-md border px-4 text-sm font-medium hover:bg-secondary"
                    >
                      {intl.formatMessage({ id: "app.cancel" })}
                    </button>
                  </Dialog.Close>
                  <button
                    type="button"
                    className="min-h-11 rounded-md bg-destructive px-4 text-sm font-semibold text-white hover:opacity-90"
                    onClick={() => {
                      setConfirmSignOut(false);
                      signOut();
                    }}
                  >
                    {intl.formatMessage({ id: "app.signOut" })}
                  </button>
                </div>
              </Dialog.Content>
            </Dialog.Portal>
          </Dialog.Root>
        </div>
      )}
    </section>
  );
}
