import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { playerSearchQuery } from "../api/player-search.queries";

export function usePlayerSearch(viewerId: string) {
  const [input, setInput] = useState("");
  const query = input.trim().normalize("NFC");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(query), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  const ready = Boolean(query) && query === debounced;
  const result = useQuery({
    ...playerSearchQuery(viewerId, ready ? query : ""),
    enabled: ready,
  });
  return {
    input,
    setInput,
    ready,
    result,
    players: ready && result.isSuccess ? result.data.players : [],
  };
}
