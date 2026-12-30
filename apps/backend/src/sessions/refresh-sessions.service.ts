import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { appSessionRequired, issueAccessToken } from "./access-token.ts";
import { SessionsDao } from "./persistence/sessions.dao.ts";
import { nowSeconds } from "./session-clock.ts";
import { credentialDigest, newCredential } from "./session-credential.ts";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const refreshFormat = /^([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/;
const recoveryWindow = 120;

let cachedRecoveryKey: { raw: string; key: Buffer } | undefined;

function recoveryKey() {
  const encoded = process.env.APPLICATION_SESSION_RECOVERY_KEY ?? "";
  if (cachedRecoveryKey && cachedRecoveryKey.raw === encoded) {
    return cachedRecoveryKey.key;
  }
  const key = Buffer.from(encoded, "base64url");
  if (key.length !== 32 || key.toString("base64url") !== encoded) {
    throw apiError(
      503,
      "SESSION_RENEWAL_UNAVAILABLE",
      "Session renewal is temporarily unavailable.",
    );
  }
  cachedRecoveryKey = { raw: encoded, key };
  return key;
}

function encrypt(token: string, context: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", recoveryKey(), iv);
  cipher.setAAD(Buffer.from(context));
  const data = Buffer.concat([
    iv,
    cipher.update(token, "utf8"),
    cipher.final(),
    cipher.getAuthTag(),
  ]);
  return data.toString("base64url");
}

function decrypt(encoded: string, context: string) {
  const data = Buffer.from(encoded, "base64url");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    recoveryKey(),
    data.subarray(0, 12),
  );
  cipher.setAAD(Buffer.from(context));
  cipher.setAuthTag(data.subarray(-16));
  return Buffer.concat([
    cipher.update(data.subarray(12, -16)),
    cipher.final(),
  ]).toString("utf8");
}

function splitCredential(credential: string | undefined) {
  const match = credential?.match(refreshFormat);
  const id = match?.[1];
  const token = match?.[2];
  if (!id || !token || !uuid.test(id)) throw appSessionRequired();
  return { id, digest: credentialDigest(token) };
}

@Injectable()
export class RefreshSessionsService {
  constructor(@Inject(SessionsDao) private readonly sessions: SessionsDao) {}

  async renew(
    credential: string | undefined,
    operationId: string,
    now = nowSeconds(),
  ) {
    const { id, digest } = splitCredential(credential);
    if (!uuid.test(operationId))
      throw apiError(400, "INVALID_INPUT", "Provide a valid renewal ID.", {
        messageKey: "input.renewal_id_invalid",
      });
    const context = `${id}:${operationId}`;
    const initial = await this.sessions.findRefreshState(id, digest, now);
    if (!initial) throw appSessionRequired();

    if (
      initial.isCurrent &&
      (initial.operationId !== operationId ||
        (initial.recoveryExpiresAt ?? 0) <= now)
    ) {
      const refreshToken = newCredential();
      const access = issueAccessToken(initial, now);
      const session = await this.sessions.rotate(
        id,
        digest,
        credentialDigest(refreshToken),
        now,
        {
          operationId,
          encryptedSuccessor: encrypt(refreshToken, context),
          expiresAt: Math.min(now + recoveryWindow, initial.expiresAt),
        },
      );
      if (session)
        return {
          access,
          refresh: `${id}.${refreshToken}`,
          expiresAt: session.expiresAt,
        };
    }

    const current = await this.sessions.findRefreshState(id, digest, now);
    if (!current) throw appSessionRequired();
    if (
      current.operationId === operationId &&
      (current.isCurrent || current.isPrevious) &&
      current.encryptedSuccessor &&
      (current.recoveryExpiresAt ?? 0) > now
    ) {
      const refresh = decrypt(current.encryptedSuccessor, context);
      return {
        access: issueAccessToken(current, now),
        refresh: `${id}.${refresh}`,
        expiresAt: current.expiresAt,
      };
    }
    if (current.wasConsumed && current.operationId !== operationId)
      await this.sessions.revoke(id, now);
    throw appSessionRequired();
  }

  async signOut(credential: string | undefined, now = nowSeconds()) {
    if (!credential || !refreshFormat.test(credential)) return;
    const { id, digest } = splitCredential(credential);
    const session = await this.sessions.findRefreshState(id, digest, now);
    if (session?.isCurrent || session?.wasConsumed)
      await this.sessions.revoke(id, now);
  }
}
