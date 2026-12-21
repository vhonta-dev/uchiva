import type { IncomingMessage, ServerResponse } from "node:http";
import {
  All,
  Controller,
  HttpException,
  Inject,
  Req,
  Res,
} from "@nestjs/common";
import { Database } from "../infrastructure/database/database.ts";

import { PublicRoute } from "../sessions/http/application-session.guard.ts";

@PublicRoute()
@Controller("db/health")
export class DatabaseHealthController {
  constructor(@Inject(Database) private readonly database: Database) {}

  @All()
  health(
    @Req() request: IncomingMessage,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      throw new HttpException({ error: "Method not allowed" }, 405);
    }
    return this.database.health();
  }
}
