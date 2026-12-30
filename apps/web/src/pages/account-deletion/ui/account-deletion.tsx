import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useIntl } from "react-intl";
import { forgetPushSubscription } from "@/entities/push-subscription";
import { SocialSignIn } from "@/pages/sign-in";
import { ApiError } from "@/shared/api/request";
import { finishWebDeletion } from "@/shared/api/web-session";
import { LanguagePicker } from "@/shared/i18n";
import { Loading, RequestError } from "@/shared/ui/request-state";
import {
  accountDeletionOptions,
  type Handoff,
  queueAccountDeletion,
} from "../api/account-deletion.client";

export function AccountDeletion() {
  const intl = useIntl();
  const client = useQueryClient();
  const [proof, setProof] = useState<string>();
  const [verification, setVerification] = useState(0);
  const options = useQuery({
    queryKey: ["account-deletion", verification],
    queryFn: ({ signal }) => {
      if (!proof)
        throw new ApiError("Sign in again.", 401, "SIGN_IN_AGAIN_REQUIRED");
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
      if (!proof)
        throw new ApiError("Sign in again.", 401, "SIGN_IN_AGAIN_REQUIRED");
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-semibold">
            {intl.formatMessage({ id: "deletion.heading" })}
          </h1>
          <LanguagePicker variant="pill" />
        </div>
        {pending ? (
          <p role="status">{intl.formatMessage({ id: "deletion.queued" })}</p>
        ) : needsSignIn ? (
          <>
            <p>{intl.formatMessage({ id: "deletion.verifyPrompt" })}</p>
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
          <Loading>{intl.formatMessage({ id: "deletion.checking" })}</Loading>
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
              {intl.formatMessage(
                { id: "deletion.signedInAs" },
                { email: <strong>{options.data.email}</strong> },
              )}
            </p>
            {options.data.player && (
              <p>
                {intl.formatMessage(
                  { id: "deletion.profileToDelete" },
                  { name: <strong>{options.data.player.displayName}</strong> },
                )}
              </p>
            )}
            <p>{intl.formatMessage({ id: "deletion.summary" })}</p>
            {options.data.competitions.length > 0 && (
              <fieldset className="space-y-2" disabled={deletion.isPending}>
                <legend className="font-semibold">
                  {intl.formatMessage({ id: "deletion.competitionsHeading" })}
                </legend>
                <p>{intl.formatMessage({ id: "deletion.competitionsHelp" })}</p>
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
                      <option value="">
                        {intl.formatMessage({
                          id: "deletion.closeCompetition",
                        })}
                      </option>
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
              {intl.formatMessage({ id: "deletion.confirmCheckbox" })}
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
              {intl.formatMessage({
                id: deletion.isPending
                  ? "deletion.submitting"
                  : "deletion.submit",
              })}
            </button>
          </form>
        )}
        <p>
          <a className="underline" href="/delete-account">
            {intl.formatMessage({ id: "deletion.infoLink" })}
          </a>
        </p>
      </section>
    </main>
  );
}
