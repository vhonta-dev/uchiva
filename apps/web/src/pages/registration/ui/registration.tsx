import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { currentPlayerQuery, registerPlayer } from "@/entities/player";
import { RequestError } from "@/shared/ui/request-state";

export function Registration({ email }: { email: string }) {
  const [name, setName] = useState("");
  const client = useQueryClient();
  const registration = useMutation({
    mutationFn: registerPlayer,
    onSuccess: (profile) =>
      client.setQueryData(currentPlayerQuery.queryKey, profile),
  });

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim() && !registration.isPending) {
      registration.mutate({ displayName: name.trim() });
    }
  }

  return (
    <section className="panel mx-auto max-w-md space-y-4">
      <h1 className="text-2xl font-semibold">Register as a player</h1>
      <form className="grid gap-4" onSubmit={submit}>
        <label className="field">
          Verified email
          <input type="email" value={email} readOnly />
        </label>
        <label className="field">
          Display name
          <input
            autoComplete="nickname"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </label>
        {registration.error && <RequestError error={registration.error} />}
        <button
          type="submit"
          className="action"
          disabled={registration.isPending || !name.trim()}
        >
          {registration.isPending ? "Registering…" : "Register"}
        </button>
      </form>
    </section>
  );
}
