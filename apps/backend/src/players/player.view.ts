export function publicPlayer(row: { id: string; display_name: string }) {
  return { id: row.id, displayName: row.display_name };
}

export function privatePlayer(
  row: Parameters<typeof publicPlayer>[0] & { email: string },
) {
  return {
    ...publicPlayer(row),
    email: row.email,
  };
}
