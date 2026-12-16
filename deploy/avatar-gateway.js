export const avatarHostname = "ping-pong-avatars.internal";
const avatarPath = /^\/avatars\/([a-f0-9-]{36}\/[a-f0-9-]{36}\.webp)$/;
const avatarPrefixPath = /^\/avatars\/([a-f0-9-]{36})$/;
const maxBytes = 256 * 1024;

export function serializedAvatarOwner(request) {
  const url = new URL(request.url);
  if (url.origin !== `http://${avatarHostname}` || url.search) return undefined;
  if (request.method === "PUT")
    return avatarPath.exec(url.pathname)?.[1].split("/")[0];
  if (request.method === "DELETE")
    return avatarPrefixPath.exec(url.pathname)?.[1];
}

export async function fetchSerializedAvatar(request, db, bucket) {
  const playerId = serializedAvatarOwner(request);
  if (!playerId) return new Response(null, { status: 404 });
  if (request.method === "PUT") {
    const active = await db
      .prepare("SELECT id FROM active_players WHERE id = ?")
      .bind(playerId)
      .first();
    return active
      ? fetchAvatar(request, bucket)
      : new Response(null, { status: 409 });
  }
  const pending = await db
    .prepare("SELECT player_id FROM account_deletions WHERE player_id = ?")
    .bind(playerId)
    .first();
  if (!pending) return new Response(null, { status: 409 });
  const page = await bucket.list({ prefix: `${playerId}/`, limit: 32 });
  if (page.objects.length)
    await bucket.delete(page.objects.map(({ key }) => key));
  return new Response(null, { status: page.truncated ? 202 : 204 });
}

export async function fetchAvatar(request, bucket) {
  const url = new URL(request.url);
  const key = avatarPath.exec(url.pathname)?.[1];
  if (url.origin !== `http://${avatarHostname}` || !key || url.search) {
    return new Response(null, { status: 404 });
  }

  switch (request.method) {
    case "GET": {
      const object = await bucket.get(key);
      return object
        ? new Response(object.body, {
            headers: { "Content-Type": "image/webp" },
          })
        : new Response(null, { status: 404 });
    }
    case "PUT": {
      const size = Number(request.headers.get("Content-Length"));
      if (!Number.isSafeInteger(size) || size <= 0 || size > maxBytes) {
        return new Response(null, { status: 413 });
      }
      if (request.headers.get("Content-Type") !== "image/webp") {
        return new Response(null, { status: 415 });
      }
      await bucket.put(key, await request.arrayBuffer());
      return new Response(null, { status: 204 });
    }
    case "DELETE":
      await bucket.delete(key);
      return new Response(null, { status: 204 });
    default:
      return new Response(null, { status: 405 });
  }
}
