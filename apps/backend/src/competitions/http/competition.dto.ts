import { Transform } from "class-transformer";
import {
  ArrayMinSize,
  IsArray,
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

export class NewCompetitionGame {
  @IsUUID("4")
  firstPlayerId!: string;

  @IsUUID("4")
  secondPlayerId!: string;

  @IsIn([11, 21])
  target!: number;
}

export class AwardPoint {
  @IsUUID("4")
  playerId!: string;

  @IsUUID("4")
  actionId!: string;
}

export class CorrectGame {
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
