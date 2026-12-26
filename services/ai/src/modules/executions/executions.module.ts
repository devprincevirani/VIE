import { Module } from "@nestjs/common";
import { MessageReceiver } from "@vie/infrastructure";
import { AI_OPTIONS, Database } from "../../infrastructure/index.js";
import { DeploymentsModule } from "../deployments/index.js";
import { createReceiver } from "./messages/create-receiver.js";
import { StepQueues } from "./step-queues.js";
import { AcceptStep } from "./use-cases/accept-step.js";
import { RunStep } from "./use-cases/run-step.js";

/** Only the worker uses this. */
@Module({
  imports: [DeploymentsModule],
  providers: [
    AcceptStep,
    RunStep,
    StepQueues,
    {
      provide: MessageReceiver,
      inject: [AI_OPTIONS, Database, AcceptStep],
      useFactory: createReceiver,
    },
  ],
})
export class ExecutionsModule {}
