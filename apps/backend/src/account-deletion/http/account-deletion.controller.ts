import type { IncomingMessage, ServerResponse } from "node:http";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import { Type } from "class-transformer";
import {
  Equals,
  IsArray,
  IsUUID,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { apiError } from "../../api-errors.ts";
import { FirebaseIdentityService } from "../../infrastructure/firebase/firebase-identity.ts";
import {
  bearerToken,
  PublicRoute,
} from "../../sessions/http/application-session.guard.ts";
import { clearSessionCookies } from "../../sessions/http/session-cookies.ts";
import { AccountDeletionService } from "../account-deletion.service.ts";

class DeletionHandoff {
  @IsUUID("4")
  competitionId!: string;

  @IsUUID("4")
  playerId!: string;
}

class ConfirmDeletion {
  @ValidateIf((_object, value) => value !== null)
  @IsUUID("4")
  playerId!: string | null;

  @Equals(true)
  confirmed!: true;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DeletionHandoff)
  handoffs!: DeletionHandoff[];
}

class OwnerDeletion extends ConfirmDeletion {
  @Equals(true)
  verifiedOwnership!: true;
}

@Controller()
export class AccountDeletionController {
  constructor(
    @Inject(AccountDeletionService)
    private readonly deletion: AccountDeletionService,
    @Inject(FirebaseIdentityService)
    private readonly firebase: FirebaseIdentityService,
  ) {}

  private async verifiedDeletionIdentity(request: IncomingMessage) {
    const identity = await this.firebase.verify(
      bearerToken(request.headers.authorization),
    );
    if (identity.authenticatedAt < Math.floor(Date.now() / 1000) - 300) {
      throw apiError(
        401,
        "RECENT_SIGN_IN_REQUIRED",
        "Sign in again to verify account ownership.",
      );
    }
    return identity;
  }

  @PublicRoute()
  @Get("me/deletion")
  async options(@Req() request: IncomingMessage) {
    return this.deletion.options(await this.verifiedDeletionIdentity(request));
  }

  @PublicRoute()
  @Post("me/deletion")
  @HttpCode(202)
  async confirm(
    @Req() request: IncomingMessage,
    @Body() input: ConfirmDeletion,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const result = await this.deletion.confirm(
      await this.verifiedDeletionIdentity(request),
      input.playerId,
      input.handoffs,
    );
    clearSessionCookies(response);
    return result;
  }

  @PublicRoute()
  @Post("admin/deletion")
  @HttpCode(202)
  async ownerDelete(
    @Req() request: IncomingMessage,
    @Body() input: OwnerDeletion,
  ) {
    if (!input.playerId)
      throw apiError(
        400,
        "INVALID_INPUT",
        "Choose the verified profile to delete.",
        { messageKey: "input.profile_to_delete_required" },
      );
    return this.deletion.ownerConfirm(
      await this.verifiedDeletionIdentity(request),
      input.playerId,
      input.handoffs,
      input.verifiedOwnership,
    );
  }
}
