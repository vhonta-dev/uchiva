import { Transform } from "class-transformer";
import { IsString, Matches } from "class-validator";

export class ProfileUpdate {
  @Transform(({ value }) => (typeof value === "string" ? value.trim() : value))
  @IsString({ message: "Display name must be text." })
  @Matches(/^[\s\S]{1,160}$/, {
    message: "Enter a display name of up to 160 characters.",
  })
  displayName!: string;
}
