import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type CanActivate,
  type ExecutionContext,
  Inject,
  Injectable,
} from "@nestjs/common";
import { identityHeader } from "../../identity.ts";
import { ApplicationSessionsService } from "../application-sessions.service.ts";

export const applicationSessionHeader = "x-ping-pong-require-app-session";
export function bearerToken(authorization: string | undefined) {
  return authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
}

@Injectable()
export class ApplicationSessionGuard implements CanActivate {
  constructor(
    @Inject(ApplicationSessionsService)
    private readonly sessions: ApplicationSessionsService,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<IncomingMessage>();
    if (request.headers[applicationSessionHeader] !== "1") return true;
    delete request.headers[identityHeader];
    const session = await this.sessions.authorize(
      bearerToken(request.headers.authorization),
    );
    request.headers[identityHeader] = session.email;
    context
      .switchToHttp()
      .getResponse<ServerResponse>()
      .setHeader("X-Ping-Pong-Authorized-Until", String(session.expiresAt));
    return true;
  }
}
