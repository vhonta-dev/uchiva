import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { PushClient } from "../apps/backend/dist/infrastructure/push.client.js";
import {
  base64Url,
  fromBase64Url,
  pushEndpointAllowed,
} from "../apps/backend/dist/infrastructure/web-push.js";

const encoder = new TextEncoder();
const appleEndpoint = "https://web.push.apple.com/QGuQyavXutnMH_endpoint";

async function vapidEnv() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const raw = new Uint8Array(
    await crypto.subtle.exportKey("raw", pair.publicKey),
  );
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  return {
    VAPID_PUBLIC_KEY: base64Url(raw),
    VAPID_PRIVATE_KEY: jwk.d,
    VAPID_SUBJECT: "https://uchiva.example.com",
    verifyKey: pair.publicKey,
  };
}

async function browserSubscription() {
  const pair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"],
  );
  const publicKey = new Uint8Array(
    await crypto.subtle.exportKey("raw", pair.publicKey),
  );
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    pair,
    publicKey,
    auth,
    keys: { p256dh: base64Url(publicKey), auth: base64Url(auth) },
  };
}

async function hkdf(salt, secret, info, bits) {
  const key = await crypto.subtle.importKey("raw", secret, "HKDF", false, [
    "deriveBits",
  ]);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "HKDF", hash: "SHA-256", salt, info },
      key,
      bits,
    ),
  );
}

// Decrypts as a user agent would, following RFC 8291 independently.
async function decrypt(body, browser) {
  const salt = body.subarray(0, 16);
  const recordSize = new DataView(body.buffer, body.byteOffset).getUint32(16);
  const keyLength = body[20];
  const senderKey = body.subarray(21, 21 + keyLength);
  const ciphertext = body.subarray(21 + keyLength);
  assert.equal(recordSize, 4096);
  assert.equal(keyLength, 65);
  const sender = await crypto.subtle.importKey(
    "raw",
    senderKey,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    [],
  );
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: sender },
      browser.pair.privateKey,
      256,
    ),
  );
  const info = new Uint8Array([
    ...encoder.encode("WebPush: info\0"),
    ...browser.publicKey,
    ...senderKey,
  ]);
  const ikm = await hkdf(browser.auth, shared, info, 256);
  const cek = await hkdf(
    salt,
    ikm,
    encoder.encode("Content-Encoding: aes128gcm\0"),
    128,
  );
  const nonce = await hkdf(
    salt,
    ikm,
    encoder.encode("Content-Encoding: nonce\0"),
    96,
  );
  const key = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, [
    "decrypt",
  ]);
  const plain = new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce },
      key,
      ciphertext,
    ),
  );
  assert.equal(plain.at(-1), 2);
  return JSON.parse(new TextDecoder().decode(plain.subarray(0, -1)));
}

function configure(t, env, proxy = "http://127.0.0.1:8123") {
  const values = {
    VAPID_PUBLIC_KEY: env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: env.VAPID_SUBJECT,
    WEB_PUSH_PROXY_URL: proxy,
  };
  const previous = Object.fromEntries(
    Object.keys(values).map((name) => [name, process.env[name]]),
  );
  Object.assign(process.env, values);
  t.after(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const client = new PushClient();
  t.after(() => client.onModuleDestroy());
  return client;
}

test("Nest Web Push sends the same encrypted payload and VAPID signature through restricted transport", async (t) => {
  const env = await vapidEnv();
  const client = configure(t, env);
  const browser = await browserSubscription();
  const payload = { kind: "switch_hands", competitionId: "c", gameId: "g" };
  const sent = [];
  t.mock.method(client, "sendRequest", async (endpoint, options) => {
    sent.push({ endpoint, options });
    return new Response(null, { status: 201 });
  });
  assert.equal(client.publicKey(), env.VAPID_PUBLIC_KEY);
  assert.deepEqual(
    await client.send([{ endpoint: appleEndpoint, ...browser.keys }], payload),
    [{ endpoint: appleEndpoint, status: 201 }],
  );
  assert.equal(sent.length, 1);
  const { headers, body, redirect, signal } = sent[0].options;
  assert.equal(redirect, "manual");
  assert.equal(signal.aborted, false);
  assert.equal(headers["Content-Encoding"], "aes128gcm");
  assert.equal(headers.TTL, "60");
  assert.equal(headers.Urgency, "high");
  assert.deepEqual(await decrypt(body, browser), payload);
  const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(
    headers.Authorization,
  );
  assert.ok(match);
  assert.equal(match[4], env.VAPID_PUBLIC_KEY);
  const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(match[2])));
  assert.equal(claims.aud, "https://web.push.apple.com");
  assert.equal(claims.sub, env.VAPID_SUBJECT);
  assert.ok(claims.exp > Date.now() / 1000);
  assert.ok(
    await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      env.verifyKey,
      fromBase64Url(match[3]),
      encoder.encode(`${match[1]}.${match[2]}`),
    ),
  );
});

test("Nest Web Push denies foreign endpoints, refuses redirects, handles timeouts and bounds fan-out", async (t) => {
  const client = configure(t, await vapidEnv());
  const browser = await browserSubscription();
  const gone = "https://fcm.googleapis.com/fcm/send/expired";
  const failing = "https://updates.push.services.mozilla.com/wpush/v2/x";
  const foreign = "https://attacker.example.com/push";
  const redirect = "https://web.push.apple.com/redirect";
  const sent = [];
  t.mock.method(client, "sendRequest", async (endpoint, options) => {
    sent.push(endpoint);
    assert.equal(options.redirect, "manual");
    if (endpoint === failing) throw new DOMException("timeout", "TimeoutError");
    if (endpoint === redirect)
      return new Response(null, {
        status: 302,
        headers: { Location: foreign },
      });
    return new Response(null, { status: 410 });
  });
  const payload = {
    kind: "takeover",
    competitionId: "c",
    gameId: "g",
    scorerName: "Player",
  };
  assert.deepEqual(
    await client.send(
      [gone, failing, foreign, redirect].map((endpoint) => ({
        endpoint,
        ...browser.keys,
      })),
      payload,
    ),
    [
      { endpoint: gone, status: 410 },
      { endpoint: failing, status: 0 },
      { endpoint: foreign, status: 0 },
      { endpoint: redirect, status: 302 },
    ],
  );
  assert.deepEqual(sent.toSorted(), [gone, failing, redirect].toSorted());
  assert.equal(
    (
      await client.send(
        Array(22).fill({ endpoint: gone, ...browser.keys }),
        payload,
      )
    ).length,
    20,
  );
  assert.deepEqual(
    await client.send([{ endpoint: gone, ...browser.keys }], {
      ...payload,
      scorerName: "x".repeat(2000),
    }),
    [],
  );
  assert.equal(pushEndpointAllowed("http://web.push.apple.com/x"), false);
  assert.equal(pushEndpointAllowed("https://web.push.apple.com:8443/x"), false);
  assert.equal(
    pushEndpointAllowed("https://user:pass@web.push.apple.com/x"),
    false,
  );
  assert.equal(
    pushEndpointAllowed("https://web.push.apple.com.evil.example/x"),
    false,
  );
  assert.equal(
    pushEndpointAllowed("https://wns2-db5p.notify.windows.com/w/"),
    true,
  );
  delete process.env.WEB_PUSH_PROXY_URL;
  assert.equal(client.publicKey(), undefined);
  assert.deepEqual(
    await client.send([{ endpoint: gone, ...browser.keys }], payload),
    [],
  );
});

test("Web Push uses CONNECT on the configured proxy and fails closed on a denied tunnel", async (t) => {
  const targets = [];
  const proxy = createServer((_request, response) =>
    response.writeHead(405).end(),
  );
  proxy.on("connect", (request, socket) => {
    targets.push(request.url);
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
  });
  proxy.listen(0, "127.0.0.1");
  await once(proxy, "listening");
  t.after(() => new Promise((resolve) => proxy.close(resolve)));
  const client = configure(
    t,
    await vapidEnv(),
    `http://127.0.0.1:${proxy.address().port}`,
  );
  const browser = await browserSubscription();
  const payload = { kind: "switch_hands", competitionId: "c", gameId: "g" };
  assert.deepEqual(
    await client.send([{ endpoint: appleEndpoint, ...browser.keys }], payload),
    [{ endpoint: appleEndpoint, status: 0 }],
  );
  assert.deepEqual(targets, ["web.push.apple.com:443"]);
});
