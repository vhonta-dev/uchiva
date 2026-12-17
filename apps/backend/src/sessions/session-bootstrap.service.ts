import { randomUUID } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import { verifiedEmail } from "../identity.ts";
import {
  accountPendingDeletion,
  PlayersService,
} from "../players/players.service.ts";
import { SessionsDao } from "./persistence/sessions.dao.ts";
import { nowSeconds } from "./session-clock.ts";
import { credentialDigest, newCredential } from "./session-credential.ts";

const sessionLifetime = 7 * 24 * 60 * 60;
const registrationLifetime = 10 * 60;

function registrationRequired() {
  return apiError(
    401,
    "REGISTRATION_GRANT_REQUIRED",
    "Sign in again to register.",
  );
}

@Injectable()
export class SessionBootstrapService {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(SessionsDao) private readonly sessions: SessionsDao,
  ) {}

  async bootstrap(identity: string | undefined) {
    const email = verifiedEmail(identity);
    const { player } = await this.players.me(email);
    if (player) {
      const { record, refreshToken } = this.newSession(player.id);
      if (!(await this.sessions.create(record))) throw accountPendingDeletion();
      return {
        kind: "session" as const,
        player,
        session: record.id,
        refreshToken,
        expiresAt: record.expiresAt,
      };
    }

    const registrationToken = newCredential();
    const now = nowSeconds();
    const expiresAt = now + registrationLifetime;
    if (
      !(await this.sessions.createRegistrationGrant(
        credentialDigest(registrationToken),
        email,
        now,
        expiresAt,
      ))
    )
      throw accountPendingDeletion();
    return {
      kind: "registration" as const,
      email,
      registrationToken,
      expiresAt,
    };
  }

  async registrationProfile(token: string | undefined) {
    return { player: null, email: await this.registrationEmail(token) };
  }

  async register(token: string | undefined, displayName: string) {
    if (!token) throw registrationRequired();
    const email = await this.registrationEmail(token);
    const name = displayName.trim();
    if (!name) throw apiError(400, "INVALID_INPUT", "Enter a display name.");
    const digest = credentialDigest(token);
    const player = await this.players.registerWithGrant(
      email,
      name,
      digest,
      nowSeconds(),
    );
    if (!player) throw registrationRequired();
    const { record, refreshToken } = this.newSession(player.id);
    if (!(await this.sessions.completeRegistration(digest, record))) {
      throw registrationRequired();
    }
    return {
      kind: "session" as const,
      player,
      session: record.id,
      refreshToken,
      expiresAt: record.expiresAt,
    };
  }

  private async registrationEmail(token: string | undefined) {
    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token))
      throw registrationRequired();
    const email = await this.sessions.findRegistrationEmail(
      credentialDigest(token),
      nowSeconds(),
    );
    if (!email) throw registrationRequired();
    return email;
  }

  private newSession(playerId: string) {
    const refreshToken = newCredential();
    const issuedAt = nowSeconds();
    return {
      refreshToken,
      record: {
        id: randomUUID(),
        playerId,
        refreshDigest: credentialDigest(refreshToken),
        issuedAt,
        expiresAt: issuedAt + sessionLifetime,
      },
    };
  }
}
