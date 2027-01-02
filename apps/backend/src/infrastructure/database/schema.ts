import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from "kysely";

export interface PlayerRow {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
  avatar_key?: string | null;
  firebase_uid?: string | null;
  approval_status?: ApprovalStatus;
}

export type ApprovalStatus = "pending" | "approved" | "rejected" | "suspended";

export interface FriendshipRow {
  first_player_id: string;
  second_player_id: string;
  requester_id: string;
  accepted_at: string | null;
}

export interface PushSubscriptionRow {
  id: string;
  player_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
  last_success_at: string | null;
}

export interface PlayerAchievementRow {
  player_id: string;
  sport: string;
  achievement_key: string;
  progress: number;
  current_tier: string | null;
  updated_at: string;
}

export interface PlayerAchievementUnlockRow {
  id: string;
  player_id: string;
  sport: string;
  achievement_key: string;
  tier: string;
  unlocked_at: string;
  acknowledged_at: string | null;
}

export interface AchievementRecalculationJobRow {
  player_id: string;
  sport: string;
  generation: number;
  silent_backfill: boolean;
  available_at: number;
  lease_id: string | null;
  lease_until: number | null;
  attempts: number;
  updated_at: string;
}

export const queries = new Kysely<{
  players: PlayerRow;
  active_players: PlayerRow;
  account_deletions: { player_id: string | null };
  push_subscriptions: PushSubscriptionRow;
  player_friendships: FriendshipRow;
  avatar_cleanup: { object_key: string; eligible_at: string };
  player_achievements: PlayerAchievementRow;
  player_achievement_unlocks: PlayerAchievementUnlockRow;
  achievement_recalculation_jobs: AchievementRecalculationJobRow;
}>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (db) => new PostgresIntrospector(db),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});
