import { Module } from "@nestjs/common";
import { Profiles } from "./use-cases/profiles.js";

@Module({ providers: [Profiles], exports: [Profiles] })
export class ProfilesModule {}
