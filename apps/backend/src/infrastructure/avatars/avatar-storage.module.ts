import { Module } from "@nestjs/common";
import { AvatarStorage } from "./avatar-storage.client.ts";

@Module({ providers: [AvatarStorage], exports: [AvatarStorage] })
export class AvatarStorageModule {}
