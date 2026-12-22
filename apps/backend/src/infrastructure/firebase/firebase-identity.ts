import { Injectable } from "@nestjs/common";
import type { GoogleAuth } from "google-auth-library";
import { importX509, type JWTVerifyGetKey, jwtVerify } from "jose";
import { apiError } from "../../api-errors.ts";
import { normalizeEmail } from "../../identity.ts";
import { workloadAuth } from "../workload-auth.ts";

const firebaseCertificateUrl =
  "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";

export type FirebaseIdentity = {
  uid: string;
  email: string;
  authenticatedAt: number;
};

type FirebaseAccount = {
  localId: string;
  email?: string;
  emailVerified?: boolean;
  disabled?: boolean;
  validSince?: string;
};

function invalidIdentity() {
  return apiError(401, "AUTHENTICATION_REQUIRED", "Sign in to continue.");
}

function unavailableIdentity() {
  return apiError(
    503,
    "IDENTITY_UNAVAILABLE",
    "Sign-in is temporarily unavailable.",
  );
}

export async function verifyFirebaseIdentity(
  token: string | undefined,
  project: string,
  getKey: JWTVerifyGetKey,
  lookup: (uid: string) => Promise<FirebaseAccount | undefined>,
): Promise<FirebaseIdentity> {
  if (!token || token.length > 16_384) throw invalidIdentity();
  const { payload, protectedHeader } = await jwtVerify(token, getKey, {
    algorithms: ["RS256"],
    issuer: `https://securetoken.google.com/${project}`,
    audience: project,
    requiredClaims: ["sub", "exp", "iat", "auth_time"],
  }).catch((error: unknown) => {
    // Transport failures from the certificate service are retryable.
    if (error instanceof Error && "getStatus" in error) throw error;
    throw invalidIdentity();
  });
  const now = Math.floor(Date.now() / 1000);
  const { sub, email, auth_time, iat, firebase } = payload;
  if (
    !protectedHeader.kid ||
    payload.aud !== project ||
    !sub ||
    sub.length > 128 ||
    (payload.user_id !== undefined && payload.user_id !== sub) ||
    typeof email !== "string" ||
    !normalizeEmail(email) ||
    payload.email_verified !== true ||
    typeof auth_time !== "number" ||
    !Number.isSafeInteger(auth_time) ||
    typeof iat !== "number" ||
    !Number.isSafeInteger(iat) ||
    auth_time > iat ||
    iat > now ||
    auth_time < 0 ||
    !firebase ||
    typeof firebase !== "object" ||
    !("sign_in_provider" in firebase) ||
    !["google.com", "apple.com"].includes(String(firebase.sign_in_provider)) ||
    "tenant" in firebase
  ) {
    throw invalidIdentity();
  }
  const account = await lookup(sub).catch(() => {
    throw unavailableIdentity();
  });
  const validSince = Number(account?.validSince ?? 0);
  if (
    !account ||
    account.localId !== sub ||
    account.disabled ||
    account.emailVerified !== true ||
    normalizeEmail(account.email ?? "") !== normalizeEmail(email) ||
    !Number.isSafeInteger(validSince) ||
    validSince < 0 ||
    validSince > auth_time
  ) {
    throw invalidIdentity();
  }
  return { uid: sub, email: normalizeEmail(email), authenticatedAt: auth_time };
}

class FirebaseCertificates {
  private keys = new Map<string, CryptoKey>();
  private refreshAt = 0;
  private pending: Promise<void> | undefined;

  readonly key: JWTVerifyGetKey = async (header) => {
    if (!header.kid || header.alg !== "RS256") throw invalidIdentity();
    if (Date.now() >= this.refreshAt) {
      this.pending ??= this.refresh().finally(() => {
        this.pending = undefined;
      });
      await this.pending;
    }
    const key = this.keys.get(header.kid);
    if (!key) throw invalidIdentity();
    return key;
  };

  private async refresh() {
    try {
      const response = await fetch(firebaseCertificateUrl, {
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) throw new Error("Certificate request failed");
      const certificates = (await response.json()) as Record<string, string>;
      const keys = new Map<string, CryptoKey>();
      for (const [id, certificate] of Object.entries(certificates)) {
        keys.set(id, await importX509(certificate, "RS256"));
      }
      if (!keys.size) throw new Error("No token signing certificates");
      const lifetime = Number(
        /(?:^|,)\s*max-age=(\d+)/i.exec(
          response.headers.get("Cache-Control") ?? "",
        )?.[1] ?? 0,
      );
      this.keys = keys;
      this.refreshAt = Date.now() + Math.min(lifetime, 3600) * 1000;
    } catch {
      throw unavailableIdentity();
    }
  }
}

@Injectable()
export class FirebaseIdentityService {
  private readonly project =
    process.env.FIREBASE_PROJECT_ID ?? "vhonta-uchiva-auth";
  private readonly certificates = new FirebaseCertificates();
  private admin: GoogleAuth | undefined;

  private get credentials() {
    if (this.admin) return this.admin;
    try {
      this.admin = workloadAuth(
        process.env.FIREBASE_ADMIN_CREDENTIALS,
        "https://www.googleapis.com/auth/identitytoolkit",
        {
          project: this.project,
          url: `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/uchiva-identity-runtime@${this.project}.iam.gserviceaccount.com:generateAccessToken`,
        },
      );
    } catch {
      throw unavailableIdentity();
    }
    return this.admin;
  }

  async lookup(uid: string): Promise<FirebaseAccount | undefined> {
    const response = await this.credentials.request<{
      users?: FirebaseAccount[];
    }>({
      url: `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(this.project)}/accounts:lookup`,
      method: "POST",
      data: { localId: [uid] },
      timeout: 5000,
      retry: false,
    });
    return response.data.users?.find((user) => user.localId === uid);
  }

  verify(token: string | undefined) {
    return verifyFirebaseIdentity(
      token,
      this.project,
      this.certificates.key,
      (uid) => this.lookup(uid),
    );
  }

  async deleteUser(uid: string) {
    if (!(await this.lookup(uid))) return;
    await this.credentials.request({
      url: `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(this.project)}/accounts:delete`,
      method: "POST",
      data: { localId: uid },
      timeout: 5000,
      retry: false,
    });
  }
}
