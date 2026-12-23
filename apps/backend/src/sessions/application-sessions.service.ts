import { Inject, Injectable } from "@nestjs/common";
import type { PlayerRow } from "../infrastructure/database/schema.ts";
import { appSessionRequired, verifyAccessToken } from "./access-token.ts";
import { SessionsDao } from "./persistence/sessions.dao.ts";
import { nowSeconds } from "./session-clock.ts";

@Injectable()
export class ApplicationSessionsService {
  constructor(@Inject(SessionsDao) private readonly sessions: SessionsDao) {}

  async authorize(token: string | undefined, now = nowSeconds()) {
    if (!token) throw appSessionRequired();
    const claims = verifyAccessToken(token, now);
    const session = await this.sessions.findActiveIdentity(claims.id, now);
    if (!session || session.playerId !== claims.playerId)
      throw appSessionRequired();
    const player: PlayerRow & { deletion_pending: false } = {
      id: session.playerId,
      email: session.email,
      display_name: session.displayName,
      created_at: session.createdAt,
      avatar_key: session.avatarKey,
      firebase_uid: session.firebaseUid,
      approval_status: session.approvalStatus,
      deletion_pending: false,
    };
    return {
      id: session.id,
      playerId: session.playerId,
      issuedAt: session.issuedAt,
      expiresAt: Math.min(claims.expiresAt, session.expiresAt),
      email: session.email,
      firebaseUid: session.firebaseUid,
      player,
    };
  }

  async signOut(token: string | undefined, now = nowSeconds()) {
    const session = await this.authorize(token, now);
    await this.sessions.revoke(session.id, now);
  }
}
