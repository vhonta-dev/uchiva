import type { IncomingMessage, ServerResponse } from "node:http";
import { All, Controller, HttpException, Req, Res } from "@nestjs/common";

import { PublicRoute } from "../sessions/http/application-session.guard.ts";

@PublicRoute()
@Controller("health")
export class HealthController {
  @All()
  health(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      throw new HttpException({ error: "Method not allowed" }, 405);
    }

    return { status: "ok" };
  }
}
