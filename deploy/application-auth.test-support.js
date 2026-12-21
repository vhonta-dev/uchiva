import { randomBytes, randomUUID } from "node:crypto";
import { apiError } from "../apps/backend/dist/api-errors.js";
import { FirebaseIdentityService } from "../apps/backend/dist/infrastructure/firebase/firebase-identity.js";
import { issueAccessToken } from "../apps/backend/dist/sessions/access-token.js";
import { SessionBootstrapService } from "../apps/backend/dist/sessions/session-bootstrap.service.js";

export function testIdentity(email) {
  const normalized = email.trim().toLowerCase();
  return {
    uid: `test:${normalized}`,
    email: normalized,
    authenticatedAt: Math.floor(Date.now() / 1000),
  };
}
export const firebaseProof = (email) =>
  `test-firebase.${Buffer.from(email).toString("base64url")}`;

export function testApplicationKeys(t) {
  const signingKey = randomBytes(32);
  const env = {
    APPLICATION_SESSION_KEY_ID: "test",
    APPLICATION_SESSION_KEYS: JSON.stringify({
      test: signingKey.toString("base64url"),
    }),
    APPLICATION_SESSION_RECOVERY_KEY: randomBytes(32).toString("base64url"),
    APPLICATION_SESSION_ORIGIN: "https://uchiva.vhonta.dev",
  };
  const previous = Object.fromEntries(
    Object.keys(env).map((name) => [name, process.env[name]]),
  );
  Object.assign(process.env, env);
  t.after(() => {
    for (const name of Object.keys(env)) {
      if (previous[name] === undefined) delete process.env[name];
      else process.env[name] = previous[name];
    }
  });
  return signingKey;
}

export function syntheticFirebase(t, app) {
  t.mock.method(app.get(FirebaseIdentityService), "verify", async (token) => {
    if (!token?.startsWith("test-firebase."))
      throw apiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
    return testIdentity(
      Buffer.from(token.slice("test-firebase.".length), "base64url").toString(
        "utf8",
      ),
    );
  });
}

export function fixtureSessions(app, database) {
  const bootstrap = app.get(SessionBootstrapService);
  const tokens = new Map();
  async function issueSession(email) {
    const result = await bootstrap.bootstrapFirebase(testIdentity(email));
    if (result.kind !== "session") return undefined;
    return issueAccessToken(
      {
        id: result.session,
        playerId: result.player.id,
        expiresAt: result.expiresAt,
      },
      Math.floor(Date.now() / 1000),
    ).token;
  }
  return {
    issueSession,
    async bearer(email) {
      if (!email) return undefined;
      const { email: normalized } = testIdentity(email);
      if (!tokens.has(normalized)) {
        const row = await database
          .prepare("SELECT id,approval_status FROM players WHERE email=?")
          .bind(normalized)
          .first();
        if (row?.approval_status !== "approved") return undefined;
        const token = await issueSession(normalized);
        if (token) tokens.set(normalized, token);
      }
      return tokens.get(normalized);
    },
    // Product tests seed approved profiles as if imported at cutover. Public
    // signup, approval and token verification use their dedicated HTTP tests.
    async registerApproved(email, displayName) {
      const { uid, email: normalized } = testIdentity(email);
      await database
        .prepare(`INSERT INTO players(id,email,display_name,created_at,firebase_uid)
        VALUES(?,?,?,?,?) ON CONFLICT(email) DO NOTHING`)
        .bind(
          randomUUID(),
          normalized,
          displayName.trim(),
          new Date().toISOString(),
          uid,
        )
        .run();
      const result = await bootstrap.bootstrapFirebase(
        testIdentity(normalized),
      );
      if (result.kind !== "session")
        throw new Error("Approved fixture must sign in");
      tokens.set(
        normalized,
        issueAccessToken(
          {
            id: result.session,
            playerId: result.player.id,
            expiresAt: result.expiresAt,
          },
          Math.floor(Date.now() / 1000),
        ).token,
      );
      return { player: result.player };
    },
  };
}
