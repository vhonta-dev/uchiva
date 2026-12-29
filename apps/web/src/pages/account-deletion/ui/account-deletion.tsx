import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { forgetPushSubscription } from "@/entities/push-subscription";
import { SocialSignIn } from "@/pages/sign-in";
import { ApiError } from "@/shared/api/request";
import { finishWebDeletion } from "@/shared/api/web-session";
import { Loading, RequestError } from "@/shared/ui/request-state";
import {
  accountDeletionOptions,
  type Handoff,
  queueAccountDeletion,
} from "../api/account-deletion.client";

export function AccountDeletion() {
  const client = useQueryClient();
  const [proof, setProof] = useState<string>();
  const [verification, setVerification] = useState(0);
  const options = useQuery({
    queryKey: ["account-deletion", verification],
    queryFn: ({ signal }) => {
      if (!proof) throw new Error("Sign in again.");
      return accountDeletionOptions(signal, proof);
    },
    enabled: Boolean(proof),
    retry: false,
  });
  const [successors, setSuccessors] = useState<Record<string, string>>({});
  const [confirmed, setConfirmed] = useState(false);
  const deletion = useMutation({
    mutationFn: ({
      playerId,
      handoffs,
    }: {
      playerId: string | null;
      handoffs: Handoff[];
    }) => {
      if (!proof) throw new Error("Sign in again.");
      return queueAccountDeletion(playerId, handoffs, proof);
    },
    onSuccess: () => {
      client.removeQueries({
        predicate: ({ queryKey }) =>
          queryKey[0] !== "session-config" &&
          queryKey[0] !== "account-deletion",
      });
      setProof(undefined);
    },
  });
  const pending =
    deletion.isSuccess ||
    options.data?.status === "queued" ||
    (options.error instanceof ApiError &&
      options.error.code === "ACCOUNT_DELETION_PENDING");
  useEffect(() => {
    if (!pending) return;
    finishWebDeletion();
    setProof(undefined);
    client.removeQueries({
      predicate: ({ queryKey }) =>
        queryKey[0] !== "session-config" && queryKey[0] !== "account-deletion",
    });
    void forgetPushSubscription().catch(() => undefined);
  }, [pending, client]);
  const needsSignIn =
    !proof ||
    (options.error instanceof ApiError && options.error.status === 401) ||
    (deletion.error instanceof ApiError && deletion.error.status === 401);

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <section className="panel space-y-4">
        <h1 className="text-2xl font-semibold">Delete your Uchiva account</h1>
        {pending ? (
          <p role="status">
            Your deletion request is queued. Your account is signed out and
            cleanup will continue in the background.
          </p>
        ) : needsSignIn ? (
          <>
            <p>
              Verify the Google or Apple account you want to delete. Sign in
              again even if you already have an Uchiva session.
            </p>
            <SocialSignIn
              onProof={async (fresh) => {
                deletion.reset();
                setConfirmed(false);
                setSuccessors({});
                setProof(fresh);
                setVerification((value) => value + 1);
              }}
            />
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
              deletion.mutate({
                playerId: options.data.player?.id ?? null,
                handoffs,
              });
            }}
          >
            <p>
              Signed in as <strong>{options.data.email}</strong>.
            </p>
            {options.data.player && (
              <p>
                Uchiva profile to delete{" "}
                <strong>{options.data.player.displayName}</strong>.
              </p>
            )}
            <p>
              Deletion removes your Uchiva identity and any associated profile,
              photos, friendships, matches and history. Affected live games
              stop, and your account is signed out on every device. Your Google
              or Apple account remains available.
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
