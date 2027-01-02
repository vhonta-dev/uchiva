import { IsIn, IsOptional } from "class-validator";
import { ACHIEVEMENT_SPORTS, type AchievementSport } from "../rules/types.ts";

export class AchievementsQueryDto {
  @IsOptional()
  @IsIn(ACHIEVEMENT_SPORTS, { message: "Unsupported achievement sport." })
  sport?: AchievementSport;
}
