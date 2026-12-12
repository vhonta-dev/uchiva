import assert from "node:assert/strict";
import { test } from "node:test";
import {
  base64Url,
  fetchPush,
  fromBase64Url,
  pushEndpointAllowed,
  pushHostname,
} from "./push-gateway.js";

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
    VAPID_SUBJECT: "https://ping-pong.example.com",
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

function sendRequest(body, path = "/send", method = "POST") {
  return new Request(`http://${pushHostname}${path}`, {
    method,
    ...(method === "POST" && { body: JSON.stringify(body) }),
  });
}

test("push gateway encrypts the payload and signs a VAPID token", async () => {
  const env = await vapidEnv();
  const browser = await browserSubscription();
  const payload = { kind: "switch_hands", competitionId: "c", gameId: "g" };
  const sent = [];
  const response = await fetchPush(
    sendRequest({
      subscriptions: [{ endpoint: appleEndpoint, keys: browser.keys }],
      payload,
      ttl: 60,
      urgency: "high",
    }),
    env,
    async (endpoint, options) => {
      sent.push({ endpoint, options });
      return new Response(null, { status: 201 });
    },
  );
  assert.deepEqual(await response.json(), {
    results: [{ endpoint: appleEndpoint, status: 201 }],
  });
  assert.equal(sent.length, 1);
  const { headers, body, redirect } = sent[0].options;
  assert.equal(redirect, "manual");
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

test("push gateway reports each endpoint and sends only to push services", async () => {
  const env = await vapidEnv();
  const browser = await browserSubscription();
  const gone = "https://fcm.googleapis.com/fcm/send/expired";
  const failing = "https://updates.push.services.mozilla.com/wpush/v2/x";
  const foreign = "https://attacker.example.com/push";
  const sent = [];
  const response = await fetchPush(
    sendRequest({
      subscriptions: [gone, failing, foreign].map((endpoint) => ({
        endpoint,
        keys: browser.keys,
      })),
      payload: { kind: "takeover", competitionId: "c", gameId: "g" },
      ttl: 60,
      urgency: "high",
    }),
    env,
    async (endpoint) => {
      sent.push(endpoint);
      if (endpoint === failing) throw new Error("timeout");
      return new Response(null, { status: 410 });
    },
  );
  assert.deepEqual(await response.json(), {
    results: [
      { endpoint: gone, status: 410 },
      { endpoint: failing, status: 0 },
      { endpoint: foreign, status: 0 },
    ],
  });
  // Delivery runs concurrently, so only the response preserves request order.
  assert.deepEqual(sent.toSorted(), [gone, failing].toSorted());
});

test("push gateway rejects wrong routes, missing keys and invalid input", async () => {
  const env = await vapidEnv();
  const valid = {
    subscriptions: [],
    payload: { kind: "switch_hands" },
    ttl: 60,
    urgency: "high",
  };
  assert.equal(
    (await fetchPush(sendRequest(valid, "/other"), env)).status,
    404,
  );
  assert.equal(
    (await fetchPush(sendRequest(valid, "/send", "GET"), env)).status,
    405,
  );
  assert.equal((await fetchPush(sendRequest(valid), {})).status, 503);
  for (const invalid of [
    { ...valid, subscriptions: [{ endpoint: appleEndpoint }] },
    { ...valid, ttl: -1 },
    { ...valid, urgency: "now" },
    { ...valid, payload: { text: "x".repeat(2000) } },
    { ...valid, subscriptions: Array(21).fill({}) },
  ]) {
    assert.equal((await fetchPush(sendRequest(invalid), env)).status, 400);
  }
  assert.equal(pushEndpointAllowed("http://web.push.apple.com/x"), false);
  assert.equal(pushEndpointAllowed("https://web.push.apple.com:8443/x"), false);
  assert.equal(
    pushEndpointAllowed("https://wns2-db5p.notify.windows.com/w/"),
    true,
  );
});
