import { Inject, Injectable } from "@nestjs/common";
import { apiError } from "../api-errors.ts";
import type {
  FriendshipRow,
  PlayerRow,
} from "../infrastructure/database/schema.ts";
import { publicPlayer } from "../players/player.view.ts";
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

function relationshipView(
  row: FriendshipRow & { player_id: string; display_name: string },
  callerId: string,
) {
  const status =
    row.accepted_at !== null
      ? "friends"
      : row.requester_id === callerId
        ? "outgoing"
        : "incoming";
  return { playerId: row.player_id, displayName: row.display_name, status };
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

  async legacyPlayers(identity: PlayerRow | undefined) {
    const caller = await this.players.resolvePlayer(identity);
    const friends = await this.dao.acceptedFriends(caller.id);
    // Previous roster forms also look up the organizer in this list.
    return { players: [caller, ...friends].map(publicPlayer) };
  }

  async send(identity: string | PlayerRow | undefined, playerId: string) {
    const caller = await this.players.resolvePlayer(identity);
    const otherId = playerId.toLowerCase();
    const pair = pairFor(caller.id, otherId);
    const saved = await this.dao.send(pair, caller.id);
    if (!saved) {
      throw apiError(
        404,
        "PLAYER_NOT_FOUND",
        "That player could not be found.",
      );
    }
    return relationshipView(saved, caller.id);
  }

  async accept(identity: string | PlayerRow | undefined, playerId: string) {
    const caller = await this.players.resolvePlayer(identity);
    const otherId = playerId.toLowerCase();
    const pair = pairFor(caller.id, otherId);
    const saved = await this.dao.accept(pair, caller.id, otherId);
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
