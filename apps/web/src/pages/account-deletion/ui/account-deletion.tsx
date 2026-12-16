import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ApiError } from "@/shared/api/request";
import {
  appSessionsEnabled,
  signOutWeb,
  startWebSignIn,
} from "@/shared/api/web-session";
import { Loading, RequestError } from "@/shared/ui/request-state";
import {
  accountDeletionOptions,
  type Handoff,
  queueAccountDeletion,
} from "../api/account-deletion.client";

export function AccountDeletion() {
  const client = useQueryClient();
  const options = useQuery({
    queryKey: ["account-deletion"],
    queryFn: ({ signal }) => accountDeletionOptions(signal),
    retry: false,
  });
  const [successors, setSuccessors] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const deletion = useMutation({
    mutationFn: ({
      playerId,
      handoffs,
    }: {
      playerId: string;
      handoffs: Handoff[];
    }) => queueAccountDeletion(playerId, handoffs),
    onSuccess: () => {
      client.removeQueries({
        predicate: ({ queryKey }) =>
          queryKey[0] !== "session-config" &&
          queryKey[0] !== "account-deletion",
      });
      if (appSessionsEnabled()) void signOutWeb().catch(() => undefined);
    },
  });
  const pending =
    deletion.isSuccess ||
    options.data?.status === "queued" ||
    (options.error instanceof ApiError &&
      options.error.code === "ACCOUNT_DELETION_PENDING");
  const needsSignIn =
    options.error instanceof ApiError && options.error.status === 401;
  const noAccount =
    options.error instanceof ApiError &&
    options.error.code === "ACCOUNT_NOT_FOUND";

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <section className="panel space-y-4">
        <h1 className="text-2xl font-semibold">Delete your Uchiva account</h1>
        {pending ? (
          <p role="status">
            Your deletion request is queued. Your account is signed out and
            cleanup will continue in the background.
          </p>
        ) : needsSignIn || noAccount ? (
          <>
            <p>
              {noAccount
                ? "An Uchiva account was not found for this sign-in."
                : "Sign in with the account you want to delete."}
            </p>
            <button type="button" className="action" onClick={startWebSignIn}>
              {noAccount ? "Sign in with another account" : "Sign in"}
            </button>
          </>
        ) : options.isPending ? (
          <Loading>Checking your account…</Loading>
        ) : options.error ? (
          <RequestError
            error={options.error}
            retry={() => void options.refetch()}
          />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!confirmed || deletion.isPending) return;
              const handoffs = options.data.competitions.flatMap(
                (competition) => {
                  const playerId = successors[competition.id];
                  return competition.successors.some(
                    (player) => player.id === playerId,
                  ) && playerId
                    ? [{ competitionId: competition.id, playerId }]
                    : [];
                },
              );
              deletion.mutate({ playerId: options.data.player.id, handoffs });
            }}
          >
            <p>
              Signed in as <strong>{options.data.player.displayName}</strong> (
              {options.data.player.email}).
            </p>
            <p>
              Deletion removes your profile, photos, friendships, matches, and
              associated history. Affected live games stop, and your account is
              signed out on every device.
            </p>
            {options.data.competitions.length > 0 && (
              <fieldset className="space-y-2" disabled={deletion.isPending}>
                <legend className="font-semibold">
                  Competitions you organize
                </legend>
                <p>
                  Choose an organizer to keep a competition open. A competition
                  without an eligible successor closes.
                </p>
                {options.data.competitions.map((competition) => (
                  <label className="field wrap-anywhere" key={competition.id}>
                    {competition.name}
                    <select
                      value={successors[competition.id] ?? ""}
                      onChange={(event) => {
                        const value = event.currentTarget.value;
                        setSuccessors((current) => ({
                          ...current,
                          [competition.id]: value,
                        }));
                      }}
                    >
                      <option value="">Close competition</option>
                      {competition.successors.map((player) => (
                        <option key={player.id} value={player.id}>
                          {player.displayName}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </fieldset>
            )}
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                className="mt-1"
                checked={confirmed}
                disabled={deletion.isPending}
                onChange={(event) => setConfirmed(event.currentTarget.checked)}
              />
              I understand this permanently deletes my Uchiva account.
            </label>
            {deletion.error && (
              <RequestError
                error={deletion.error}
                retry={() => {
                  deletion.reset();
                  void options.refetch();
                }}
              />
            )}
            <button
              type="submit"
              className="action text-destructive"
              disabled={!confirmed || deletion.isPending}
            >
              {deletion.isPending ? "Submitting…" : "Delete account"}
            </button>
          </form>
        )}
        <p>
          <a className="underline" href="/delete-account">
            Deletion information and sign-in help
          </a>
        </p>
      </section>
    </main>
  );
}
