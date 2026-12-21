import { Module } from "@nestjs/common";
import { FirebaseIdentityService } from "./firebase-identity.ts";

@Module({
  providers: [FirebaseIdentityService],
  exports: [FirebaseIdentityService],
})
export class FirebaseModule {}
