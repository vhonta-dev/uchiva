import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import type {
  FriendshipRow,
  PlayerRow,
} from "../infrastructure/database/schema.ts";
import { PlayersService } from "../players/players.service.ts";
import { FriendshipsDao } from "./persistence/friendships.dao.ts";

function pairFor(callerId: string, otherId: string) {
  if (callerId === otherId) {
    throw apiError(400, "INVALID_FRIEND_TARGET", "Choose another player.");
  }
  const [first, second] =
    callerId < otherId ? [callerId, otherId] : [otherId, callerId];
  return {
    first_player_id: first,
    second_player_id: second,
  };
}

function relationshipView(row: FriendshipRow, callerId: string) {
  const playerId =
    row.first_player_id === callerId
      ? row.second_player_id
      : row.first_player_id;
  const status =
    row.accepted_at !== null
      ? "friends"
      : row.requester_id === callerId
        ? "outgoing"
        : "incoming";
  return { playerId, status };
}

@Injectable()
export class FriendshipsService {
  constructor(
    @Inject(PlayersService) private readonly players: PlayersService,
    @Inject(FriendshipsDao) private readonly dao: FriendshipsDao,
  ) {}

  async list(identity: string | PlayerRow | undefined) {
    const caller = await this.players.resolvePlayer(identity);
    const relationships = await this.dao.list(caller.id);
    return {
      relationships: relationships.map((row) =>
        relationshipView(row, caller.id),
      ),
    };
  }

  async send(identity: string | PlayerRow | undefined, playerId: string) {
    const caller = await this.players.resolvePlayer(identity);
    const otherId = playerId.toLowerCase();
    const pair = pairFor(caller.id, otherId);
    const target = await this.dao.hasPlayer(otherId);
    if (!target) {
      throw apiError(
        404,
        "PLAYER_NOT_FOUND",
        "That player could not be found.",
      );
    }

    const saved = await this.dao.send(pair, caller.id);
    if (!saved) {
      throw apiError(
        503,
        "DATABASE_UNAVAILABLE",
        "Unable to load the friend request.",
      );
    }
    return relationshipView(saved, caller.id);
  }

  async accept(identity: string | PlayerRow | undefined, playerId: string) {
    const caller = await this.players.resolvePlayer(identity);
    const otherId = playerId.toLowerCase();
    const pair = pairFor(caller.id, otherId);
    const saved = await this.dao.accept(pair, otherId);
    if (!saved) {
      throw apiError(
        404,
        "FRIEND_REQUEST_NOT_FOUND",
        "There is no friend request from this player.",
      );
    }
    if (saved.requester_id !== otherId) {
      throw apiError(
        403,
        "NOT_FRIEND_REQUEST_RECIPIENT",
        "Only the recipient can accept this request.",
      );
    }
    return relationshipView(saved, caller.id);
  }
}
