import { Transform } from "class-transformer";
import {
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
} from "class-validator";

export class CatalogMetadataDto {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString()
  @Length(1, 120)
  name!: string;
}

export class TierAssignmentDto {
  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(/T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/)
  expiresAt?: string | null;
}
