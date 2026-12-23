import { Transform } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from "class-validator";

import {
  type FirstServeStrategy,
  firstServeStrategies,
} from "../game-rules.ts";
import { type ScoringMode, scoringModes } from "../scoring-mode.ts";

export class NewCompetition {
  @IsOptional()
  @IsIn(firstServeStrategies)
  firstServeStrategy?: FirstServeStrategy;

  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString({ message: "Enter a competition name." })
  @IsNotEmpty({ message: "Enter a competition name." })
  name!: string;

  @IsArray()
  @ArrayMinSize(2)
  @IsUUID("4", { each: true })
  playerIds!: string[];
}

export class GamePair {
  @IsUUID("4")
  firstPlayerId!: string;

  @IsUUID("4")
  secondPlayerId!: string;
}

export class NewCompetitionGame extends GamePair {
  @IsIn([11, 21])
  target!: number;

  @IsOptional()
  @IsIn(scoringModes)
  scoringMode?: ScoringMode;
}

export class WatchReadiness {
  @IsBoolean()
  ready!: boolean;
}

export class ScoringVersion {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  modeVersion?: number;
}

export class UpdateScoringMode {
  @IsUUID("4")
  actionId!: string;

  @IsIn(scoringModes)
  mode!: ScoringMode;

  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  modeVersion!: number;
}

export class AwardPoint extends ScoringVersion {
  @IsUUID("4")
  playerId!: string;

  @IsUUID("4")
  actionId!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  expectedSequence?: number;
}

export class CorrectGame extends ScoringVersion {
  @IsUUID("4")
  actionId!: string;

  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  expectedSequence!: number;

  @IsUUID("4")
  targetId!: string;
}

export class StartRematch {
  @IsOptional()
  @IsUUID("4")
  actionId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  expectedHistoryVersion?: number;
}

export class DismissGame {
  @IsInt()
  @Min(1)
  @Max(Number.MAX_SAFE_INTEGER)
  expectedHistoryVersion!: number;
}

export class GameMutationView {
  @IsOptional()
  @IsIn(["scoreboard"])
  view?: "scoreboard";
}
