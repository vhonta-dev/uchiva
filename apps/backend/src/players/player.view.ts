export function publicPlayer(row: { id: string; display_name: string }) {
  return { id: row.id, displayName: row.display_name };
}
