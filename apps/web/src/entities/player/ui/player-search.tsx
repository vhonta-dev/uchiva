import { useIntl } from "react-intl";
import { Loading, RequestError } from "@/shared/ui/request-state";
import type { usePlayerSearch } from "../model/use-player-search";

export function PlayerSearch({
  search: { input, setInput, ready, result, players },
}: {
  search: ReturnType<typeof usePlayerSearch>;
}) {
  const intl = useIntl();
  return (
    <div className="grid gap-2">
      <label className="field">
        {intl.formatMessage({ id: "players.searchLabel" })}
        <input
          type="search"
          value={input}
          maxLength={160}
          onChange={(event) => setInput(event.target.value)}
        />
      </label>
      {ready && result.isPending && (
        <Loading>{intl.formatMessage({ id: "players.searching" })}</Loading>
      )}
      {ready && result.isError && (
        <RequestError
          error={result.error}
          retry={() => void result.refetch()}
        />
      )}
      {ready && result.isSuccess && players.length === 0 && (
        <p role="status" className="text-sm text-muted-foreground">
          {intl.formatMessage({ id: "players.noMatches" })}
        </p>
      )}
    </div>
  );
}
