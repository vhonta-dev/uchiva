import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { GoogleAuth } from "google-auth-library";
import { generateKeyPair, SignJWT } from "jose";
import {
  FirebaseIdentityService,
  verifyFirebaseIdentity,
} from "../apps/backend/dist/infrastructure/firebase/firebase-identity.js";

test("Firebase bootstrap validates signature, project, provider, verified email and revocation", async () => {
  const project = "uchiva-test-auth";
  const uid = "synthetic-uid";
  const now = Math.floor(Date.now() / 1000);
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const wrongKey = await generateKeyPair("RS256");
  const claims = {
    iss: `https://securetoken.google.com/${project}`,
    aud: project,
    sub: uid,
    iat: now,
    exp: now + 3600,
    auth_time: now - 60,
    email: "Player@Example.test",
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
  };
  const sign = (
    override = {},
    key = privateKey,
    header = { alg: "RS256", kid: "test" },
  ) =>
    new SignJWT({ ...claims, ...override })
      .setProtectedHeader(header)
      .sign(key);
  let lookups = 0;
  const lookup =
    (override = {}) =>
    async (target) => {
      lookups++;
      assert.equal(target, uid);
      return {
        localId: uid,
        email: claims.email,
        emailVerified: true,
        validSince: "0",
        ...override,
      };
    };
  const verify = (token, userLookup = lookup()) =>
    verifyFirebaseIdentity(token, project, async () => publicKey, userLookup);
  const token = await sign();
  assert.deepEqual(await verify(token), {
    uid,
    email: "player@example.test",
    authenticatedAt: now - 60,
  });
  assert.equal(
    (await verify(await sign({ firebase: { sign_in_provider: "apple.com" } })))
      .uid,
    uid,
  );
  for (const invalid of [
    undefined,
    "malformed",
    await sign({}, wrongKey.privateKey),
    await sign({ iss: "https://securetoken.google.com/other-project" }),
    await sign({ aud: "other-project" }),
    await sign({ aud: [project, "other-project"] }),
    await sign({ exp: now - 1 }),
    await sign({ iat: now + 60 }),
    await sign({ auth_time: now + 60 }),
    await sign({ email_verified: false }),
    await sign({ sub: "" }),
    await sign({ firebase: { sign_in_provider: "password" } }),
    await sign({
      firebase: { sign_in_provider: "google.com", tenant: "other" },
    }),
    await sign({}, privateKey, { alg: "RS256" }),
  ]) {
    const before = lookups;
    await assert.rejects(verify(invalid), (error) => error.status === 401);
    assert.equal(lookups, before);
  }
  for (const account of [
    { disabled: true },
    { validSince: String(now - 30) },
    { emailVerified: false },
    { localId: "another-user" },
    { email: "different@example.test" },
  ]) {
    await assert.rejects(
      verify(token, lookup(account)),
      (error) => error.status === 401,
    );
  }
  await assert.rejects(
    verify(token, async () => undefined),
    (error) => error.status === 401,
  );
  await assert.rejects(
    verify(token, async () => {
      throw new Error("offline");
    }),
    (error) => error.status === 503,
  );
});

test("Firebase administrative calls are confined to the configured identity project", async (t) => {
  const names = [
    "FIREBASE_PROJECT_ID",
    "FIREBASE_ADMIN_CREDENTIALS",
    "GOOGLE_APPLICATION_CREDENTIALS",
  ];
  const before = Object.fromEntries(
    names.map((name) => [name, process.env[name]]),
  );
  t.after(() => {
    for (const name of names) {
      if (before[name] === undefined) delete process.env[name];
      else process.env[name] = before[name];
    }
  });
  process.env.FIREBASE_PROJECT_ID = "uchiva-test-auth";
  process.env.GOOGLE_APPLICATION_CREDENTIALS = "/gcs-only.json";
  delete process.env.FIREBASE_ADMIN_CREDENTIALS;
  const identity = new FirebaseIdentityService();
  await assert.rejects(identity.lookup("uid"), (error) => error.status === 503);
  const directory = await mkdtemp(join(tmpdir(), "uchiva-firebase-admin-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const credentialPath = join(directory, "identity.json");
  await writeFile(
    credentialPath,
    JSON.stringify({
      type: "external_account",
      audience:
        "//iam.googleapis.com/projects/123/locations/global/workloadIdentityPools/test/providers/test",
      subject_token_type: "urn:ietf:params:oauth:token-type:jwt",
      token_url: "https://sts.googleapis.com/v1/token",
      service_account_impersonation_url:
        "https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/uchiva-identity-runtime@uchiva-test-auth.iam.gserviceaccount.com:generateAccessToken",
      credential_source: { file: "/var/run/workload/token" },
    }),
  );
  process.env.FIREBASE_ADMIN_CREDENTIALS = credentialPath;
  let exists = true;
  const calls = [];
  t.mock.method(GoogleAuth.prototype, "request", async (options) => {
    calls.push(options);
    if (options.url.endsWith(":delete")) {
      exists = false;
      return { data: {} };
    }
    return { data: { users: exists ? [{ localId: "uid" }] : [] } };
  });
  await identity.deleteUser("uid");
  await identity.deleteUser("uid");
  assert.deepEqual(
    calls.map(({ url, data }) => [url, data]),
    [
      [
        "https://identitytoolkit.googleapis.com/v1/projects/uchiva-test-auth/accounts:lookup",
        { localId: ["uid"] },
      ],
      [
        "https://identitytoolkit.googleapis.com/v1/projects/uchiva-test-auth/accounts:delete",
        { localId: "uid" },
      ],
      [
        "https://identitytoolkit.googleapis.com/v1/projects/uchiva-test-auth/accounts:lookup",
        { localId: ["uid"] },
      ],
    ],
  );
});
