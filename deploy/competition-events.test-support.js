import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

// Read the actual Nest stream; frames can span multiple HTTP chunks.
export async function subscribeCompetition(
  fetchHttp,
  url,
  token,
  headers = {},
) {
  const abort = new AbortController();
  const response = await fetchHttp(url, {
    headers: { Authorization: `Bearer ${token}`, ...headers },
    signal: abort.signal,
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("Content-Type"), /text\/event-stream/);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  let pending;
  async function next() {
    while (!buffered.includes("\n\n")) {
      const { done, value } = await reader.read();
      if (done) return null;
      buffered += decoder.decode(value, { stream: true });
    }
    const boundary = buffered.indexOf("\n\n");
    const frame = buffered.slice(0, boundary);
    buffered = buffered.slice(boundary + 2);
    const [event, data] = frame.split("\n");
    return { event: event.slice(7), data: JSON.parse(data.slice(6)) };
  }
  return {
    async read(timeout = 3000) {
      pending ??= next();
      const result = await Promise.race([
        pending,
        delay(timeout, undefined, { ref: false }),
      ]);
      if (result !== undefined) pending = undefined;
      return result;
    },
    async revision(revision) {
      for (let attempt = 0; attempt < 20; attempt++) {
        const frame = await this.read();
        assert.ok(frame, "Expected a committed competition revision hint");
        if (
          frame.event === "competition-changed" &&
          frame.data.revision === revision
        )
          return;
      }
      assert.fail(`Missing revision ${revision}`);
    },
    async close() {
      await reader.cancel();
      abort.abort();
    },
  };
}
