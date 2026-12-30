import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Put,
  Req,
} from "@nestjs/common";
import { apiError } from "../../api-errors.ts";
import { requireUchivaOwner } from "../../players/uchiva-owner.ts";
import {
  type ApplicationSessionRequest,
  applicationPrincipal,
} from "../../sessions/http/application-session.guard.ts";
import { EntitlementsDao } from "../persistence/entitlements.dao.ts";
// biome-ignore lint/style/useImportType: Nest needs the DTOs at runtime for validation metadata.
import { CatalogMetadataDto, TierAssignmentDto } from "./entitlements.dto.ts";

function entitlementKey(key: string, pattern: RegExp) {
  if (key.length > 80 || !pattern.test(key)) {
    throw apiError(
      400,
      "INVALID_INPUT",
      "Provide a valid capability or tier key.",
      { messageKey: "input.entitlement_key_invalid" },
    );
  }
  return key;
}

const tierPattern = /^[a-z][a-z0-9_]*$/;
const capabilityPattern = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/;
const playerIdPipe = new ParseUUIDPipe({ version: "4" });

@Controller("admin/entitlements")
export class EntitlementsController {
  constructor(@Inject(EntitlementsDao) private readonly dao: EntitlementsDao) {}

  @Get()
  catalog(@Req() request: ApplicationSessionRequest) {
    requireUchivaOwner(request[applicationPrincipal]);
    return this.dao.catalog();
  }

  @Get("players/:playerId/tiers")
  assignments(
    @Req() request: ApplicationSessionRequest,
    @Param("playerId", playerIdPipe) playerId: string,
  ) {
    requireUchivaOwner(request[applicationPrincipal]);
    return this.dao.assignments(playerId.toLowerCase());
  }

  @Put("capabilities/:key")
  saveCapability(
    @Req() request: ApplicationSessionRequest,
    @Param("key") key: string,
    @Body() body: CatalogMetadataDto,
  ) {
    const owner = requireUchivaOwner(request[applicationPrincipal]);
    return this.dao.saveCapability(
      owner,
      entitlementKey(key, capabilityPattern),
      body.name,
    );
  }

  @Put("tiers/:key")
  saveTier(
    @Req() request: ApplicationSessionRequest,
    @Param("key") key: string,
    @Body() body: CatalogMetadataDto,
  ) {
    const owner = requireUchivaOwner(request[applicationPrincipal]);
    return this.dao.saveTier(
      owner,
      entitlementKey(key, tierPattern),
      body.name,
    );
  }

  @Put("tiers/:tierKey/capabilities/:capabilityKey")
  addCapability(
    @Req() request: ApplicationSessionRequest,
    @Param("tierKey") tier: string,
    @Param("capabilityKey") capability: string,
  ) {
    return this.changeLink(request, tier, capability, true);
  }

  @Delete("tiers/:tierKey/capabilities/:capabilityKey")
  removeCapability(
    @Req() request: ApplicationSessionRequest,
    @Param("tierKey") tier: string,
    @Param("capabilityKey") capability: string,
  ) {
    return this.changeLink(request, tier, capability, false);
  }

  private changeLink(
    request: ApplicationSessionRequest,
    tier: string,
    capability: string,
    add: boolean,
  ) {
    const owner = requireUchivaOwner(request[applicationPrincipal]);
    return this.dao.changeLink(
      owner,
      entitlementKey(tier, tierPattern),
      entitlementKey(capability, capabilityPattern),
      add,
    );
  }

  @Put("players/:playerId/tiers/:tierKey")
  assign(
    @Req() request: ApplicationSessionRequest,
    @Param("playerId", playerIdPipe) playerId: string,
    @Param("tierKey") tier: string,
    @Body() body: TierAssignmentDto,
  ) {
    const owner = requireUchivaOwner(request[applicationPrincipal]);
    const expiry = body.expiresAt == null ? null : new Date(body.expiresAt);
    if (expiry && !Number.isFinite(expiry.getTime())) {
      throw apiError(400, "INVALID_INPUT", "Provide a valid expiry time.", {
        messageKey: "input.expiry_invalid",
      });
    }
    return this.dao.assign(
      owner,
      playerId.toLowerCase(),
      entitlementKey(tier, tierPattern),
      expiry,
    );
  }

  @Delete("players/:playerId/tiers/:tierKey")
  revoke(
    @Req() request: ApplicationSessionRequest,
    @Param("playerId", playerIdPipe) playerId: string,
    @Param("tierKey") tier: string,
  ) {
    const owner = requireUchivaOwner(request[applicationPrincipal]);
    return this.dao.revoke(
      owner,
      playerId.toLowerCase(),
      entitlementKey(tier, tierPattern),
    );
  }
}
