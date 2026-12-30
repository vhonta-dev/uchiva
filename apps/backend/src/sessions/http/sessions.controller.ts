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
import { apiError } from "../../api-errors.ts";
import { FirebaseIdentityService } from "../../infrastructure/firebase/firebase-identity.ts";
import { issueAccessToken, requireSessionSigning } from "../access-token.ts";
import { RefreshSessionsService } from "../refresh-sessions.service.ts";
import { SessionBootstrapService } from "../session-bootstrap.service.ts";
import { nowSeconds } from "../session-clock.ts";
import { bearerToken, PublicRoute } from "./application-session.guard.ts";
import {
  browserRequest,
  clearSessionCookies,
  refreshCredential,
  registrationCredential,
  setRegistrationCookie,
  setSessionCookies,
} from "./session-cookies.ts";

type BootstrapResult = Awaited<
  ReturnType<SessionBootstrapService["bootstrapFirebase"]>
>;

function sessionResponse(
  result: BootstrapResult,
  request: IncomingMessage,
  response: ServerResponse,
) {
  const web = browserRequest(request);
  if (result.kind !== "session") {
    if (!web) return result;
    setRegistrationCookie(response, result.registrationToken, result.expiresAt);
    const { registrationToken: _registrationToken, ...status } = result;
    return status;
  }
  const { player, session, refreshToken, expiresAt } = result;
  const access = issueAccessToken(
    { id: session, playerId: player.id, expiresAt },
    nowSeconds(),
  );
  const refresh = `${session}.${refreshToken}`;
  if (web) {
    setSessionCookies(response, { access, refresh, expiresAt });
    return {
      kind: "session",
      player,
      accessExpiresAt: access.expiresAt,
      expiresAt,
    };
  }
  return { kind: "session", player, access, refresh, expiresAt };
}

@PublicRoute()
@Controller("session")
export class SessionsController {
  constructor(
    @Inject(SessionBootstrapService)
    private readonly bootstrapService: SessionBootstrapService,
    @Inject(RefreshSessionsService)
    private readonly refresh: RefreshSessionsService,
    @Inject(FirebaseIdentityService)
    private readonly firebase: FirebaseIdentityService,
  ) {}

  @Get("config")
  config() {
    return { enabled: true };
  }

  @Post("bootstrap")
  @HttpCode(200)
  async bootstrap(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    requireSessionSigning();
    const identity = await this.firebase.verify(
      bearerToken(request.headers.authorization),
    );
    return sessionResponse(
      await this.bootstrapService.bootstrapFirebase(identity),
      request,
      response,
    );
  }

  @Get("registration")
  async registration(@Req() request: IncomingMessage) {
    const token =
      request.headers.authorization !== undefined
        ? bearerToken(request.headers.authorization)
        : registrationCredential(request);
    const result =
      await this.bootstrapService.firebaseRegistrationProfile(token);
    if (!browserRequest(request)) return result;
    const { registrationToken: _registrationToken, ...status } = result;
    return status;
  }

  @Post("registration")
  @HttpCode(200)
  async register(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body() body: unknown,
  ) {
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => key !== "displayName")
    ) {
      throw apiError(
        400,
        "INVALID_INPUT",
        "Provide a display name for your profile.",
        { messageKey: "input.display_name_required" },
      );
    }
    const name = "displayName" in body ? body.displayName : undefined;
    if (name !== undefined && (typeof name !== "string" || name.length > 160)) {
      throw apiError(400, "INVALID_INPUT", "Enter a display name.", {
        messageKey: "input.display_name_max_length",
        params: { maxLength: 160 },
      });
    }
    requireSessionSigning();
    const token =
      request.headers.authorization !== undefined
        ? bearerToken(request.headers.authorization)
        : registrationCredential(request);
    return sessionResponse(
      await this.bootstrapService.firebaseRegistration(token, name),
      request,
      response,
    );
  }

  @Post("refresh")
  @HttpCode(200)
  async renew(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
    @Body("operationId") operationId: unknown,
  ) {
    if (typeof operationId !== "string")
      throw apiError(400, "INVALID_INPUT", "Provide a valid renewal ID.", {
        messageKey: "input.renewal_id_invalid",
      });
    const token =
      request.headers.authorization !== undefined
        ? bearerToken(request.headers.authorization)
        : refreshCredential(request);
    const result = await this.refresh.renew(token, operationId);
    if (browserRequest(request)) {
      setSessionCookies(response, result);
      return {
        accessExpiresAt: result.access.expiresAt,
        expiresAt: result.expiresAt,
      };
    }
    return result;
  }

  @Post("logout")
  @HttpCode(204)
  async logout(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const token =
      request.headers.authorization !== undefined
        ? bearerToken(request.headers.authorization)
        : refreshCredential(request);
    if (token) await this.refresh.signOut(token);
    if (browserRequest(request)) clearSessionCookies(response);
  }
}
