export function publicPlayer(row: {
  id: string;
  display_name: string;
  avatar_key?: string | null | undefined;
}) {
  return {
    id: row.id,
    displayName: row.display_name,
    avatarUrl: row.avatar_key
      ? `/api/players/${row.id}/avatar/${row.avatar_key.split("/").at(-1)}`
      : null,
  };
}

export function privatePlayer(
  row: Parameters<typeof publicPlayer>[0] & { email: string },
) {
  return {
    ...publicPlayer(row),
    email: row.email,
  };
}
