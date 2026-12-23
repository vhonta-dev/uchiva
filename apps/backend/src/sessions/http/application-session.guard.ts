import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type CanActivate,
  createParamDecorator,
  type ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { identityHeader } from "../../identity.ts";
import { ApplicationSessionsService } from "../application-sessions.service.ts";
import { accessCredential, verifyRequestOrigin } from "./session-cookies.ts";

const publicRoute = Symbol("publicRoute");
export const PublicRoute = () => SetMetadata(publicRoute, true);
export const applicationSessionId = Symbol("applicationSessionId");
export const applicationPrincipal = Symbol("applicationPrincipal");
export type ApplicationSessionRequest = IncomingMessage & {
  [applicationSessionId]?: string;
  [applicationPrincipal]?: Awaited<
    ReturnType<ApplicationSessionsService["authorize"]>
  >;
};
export function bearerToken(authorization: string | undefined) {
  return authorization?.match(/^Bearer ([^\s]+)$/i)?.[1];
}

export const VerifiedIdentity = createParamDecorator(
  (_data, context: ExecutionContext) =>
    context.switchToHttp().getRequest<ApplicationSessionRequest>()[
      applicationPrincipal
    ]?.email,
);

export const VerifiedPlayer = createParamDecorator(
  (_data, context: ExecutionContext) =>
    context.switchToHttp().getRequest<ApplicationSessionRequest>()[
      applicationPrincipal
    ]?.player,
);

@Injectable()
export class ApplicationSessionGuard implements CanActivate {
  constructor(
    @Inject(ApplicationSessionsService)
    private readonly sessions: ApplicationSessionsService,
    @Inject(Reflector) private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext) {
    const request = context
      .switchToHttp()
      .getRequest<ApplicationSessionRequest>();
    delete request.headers[identityHeader];
    delete request.headers["x-ping-pong-require-app-session"];
    delete request.headers["x-ping-pong-session-route"];
    delete request.headers["x-ping-pong-account-deletion-job"];
    delete request.headers["cf-access-jwt-assertion"];
    verifyRequestOrigin(request);
    const response = context.switchToHttp().getResponse<ServerResponse>();
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.setHeader("Referrer-Policy", "no-referrer");
    if (
      this.reflector.getAllAndOverride<boolean>(publicRoute, [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const session = await this.sessions.authorize(
      request.headers.authorization !== undefined
        ? bearerToken(request.headers.authorization)
        : accessCredential(request),
    );
    request[applicationSessionId] = session.id;
    request[applicationPrincipal] = session;
    return true;
  }
}
