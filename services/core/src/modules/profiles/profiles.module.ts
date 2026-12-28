import { Module } from "@nestjs/common";
import { ProfilesController } from "./http/profiles.controller.js";
import { ChangeProfiles } from "./use-cases/change-profiles.js";
import { Profiles } from "./use-cases/profiles.js";
import { ReadProfiles } from "./use-cases/read-profiles.js";

@Module({
  controllers: [ProfilesController],
  providers: [ChangeProfiles, Profiles, ReadProfiles],
  exports: [Profiles],
})
export class ProfilesModule {}
