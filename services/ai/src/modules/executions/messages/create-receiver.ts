import { MessageReceiver } from "@vie/infrastructure";
import type { AiOptions, Database, DatabaseTransaction } from "../../../infrastructure/index.js";
import type { AcceptStep } from "../use-cases/accept-step.js";

export function createReceiver(
  { REDIS_URL, prefix }: AiOptions,
  { client }: Database,
  acceptStep: AcceptStep,
): MessageReceiver<DatabaseTransaction> {
  return new MessageReceiver<DatabaseTransaction>({
    service: "ai",
    client,
    redisUrl: REDIS_URL,
    prefix,
    handlers: { "ai.run-step.v1": (message, tx) => acceptStep.run(message, tx) },
  });
}
