import { Loading, RequestError } from "@/shared/ui/request-state";
import type { usePlayerSearch } from "../model/use-player-search";

export function PlayerSearch({
  search: { input, setInput, ready, result, players },
}: {
  search: ReturnType<typeof usePlayerSearch>;
}) {
  return (
    <div className="grid gap-2">
      <label className="field">
        Find a player by name
        <input
          type="search"
          value={input}
          maxLength={160}
          onChange={(event) => setInput(event.target.value)}
        />
      </label>
      {ready && result.isPending && <Loading>Searching…</Loading>}
      {ready && result.isError && (
        <RequestError
          error={result.error}
          retry={() => void result.refetch()}
        />
      )}
      {ready && result.isSuccess && players.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          No matching players.
        </p>
      )}
    </div>
  );
}
