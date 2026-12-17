import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Post,
} from "@nestjs/common";
import { Type } from "class-transformer";
import { Equals, IsArray, IsUUID, ValidateNested } from "class-validator";
import { apiError } from "../../api-errors.ts";
import { identityHeader } from "../../identity.ts";
import { AccountDeletionService } from "../account-deletion.service.ts";

class DeletionHandoff {
  @IsUUID("4")
  competitionId!: string;

  @IsUUID("4")
  playerId!: string;
}

class ConfirmDeletion {
  @IsUUID("4")
  playerId!: string;

  @Equals(true)
  confirmed!: true;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DeletionHandoff)
  handoffs!: DeletionHandoff[];
}

@Controller()
export class AccountDeletionController {
  constructor(
    @Inject(AccountDeletionService)
    private readonly deletion: AccountDeletionService,
  ) {}

  @Get("me/deletion")
  options(@Headers(identityHeader) identity: string | undefined) {
    return this.deletion.options(identity);
  }

  @Post("me/deletion")
  @HttpCode(202)
  confirm(
    @Headers(identityHeader) identity: string | undefined,
    @Body() input: ConfirmDeletion,
  ) {
    return this.deletion.confirm(identity, input.playerId, input.handoffs);
  }

  @Post("internal/account-deletion")
  @HttpCode(200)
  scheduled(
    @Headers("x-ping-pong-account-deletion-job") job: string | undefined,
  ) {
    if (job !== "1")
      throw apiError(404, "NOT_FOUND", "This route does not exist.");
    return this.deletion.runScheduled();
  }
}
