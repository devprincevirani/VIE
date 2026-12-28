import { Inject, Injectable, Logger } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";
import { z } from "zod";
import type { VisionModelAdapter } from "../../adapters/index.js";
import type { ModelDeployment } from "../../generated/prisma/client.js";
import { AI_OPTIONS, type AiOptions, Database } from "../../infrastructure/index.js";
import { findRow, listRows, listRowsWithSteps, saveLocal } from "./data/deployments.js";
import { createAdapter, createDeployment, type Deployment } from "./deployment.js";
import { createPlatforms, LOCAL, type Platform } from "./platforms.js";
import { KeyLock } from "./keys.js";

export type QueueLimits = Pick<ModelDeployment, "id" | "requestsPerMinute" | "maxRunningCalls">;

/** The saved AIs. Every question reads the database, so a change works at once in every process. */
@Injectable()
export class Deployments {
  readonly platforms: Platform[];
  readonly keys: KeyLock;
  /** Works without the database. */
  readonly localAdapter: VisionModelAdapter;
  readonly #logger = new Logger(Deployments.name);
  readonly #localModel: string;
  readonly #local: Platform;
  #localIsSaved = false;

  constructor(
    @Inject(AI_OPTIONS) options: AiOptions,
    private readonly database: Database,
  ) {
    this.platforms = createPlatforms(options);
    this.keys = new KeyLock(options.AI_KEYS_SECRET);
    this.#localModel = options.LOCAL_AI_MODEL;
    this.#local = this.getPlatform(LOCAL);
    this.localAdapter = createAdapter(this.#local, {
      address: null,
      model: this.#localModel,
      key: null,
    });
  }

  async list(): Promise<Deployment[]> {
    await this.prepare();
    return (await listRows(this.database.client)).map((row) => this.open(row));
  }

  /** null when nobody saved it, or when it was deleted. */
  async find(id: string): Promise<Deployment | null> {
    await this.prepare();
    const row = z.uuid().safeParse(id).success ? await findRow(this.database.client, id) : null;
    return row && this.open(row);
  }

  /** What the queues need, for every AI that steps can wait for. */
  async listQueues(): Promise<QueueLimits[]> {
    await this.prepare();
    return listRowsWithSteps(this.database.client);
  }

  getPlatform(id: string): Platform {
    const platform = this.platforms.find((each) => each.id === id);
    if (platform) return platform;
    throw new ProblemException("invalid_request", "Some fields are not valid.", [
      { path: "platform", message: "VIE does not know this platform." },
    ]);
  }

  /** Reads a row and opens its key. */
  open(row: ModelDeployment): Deployment {
    const platform = this.getPlatform(row.platform);
    const key = row.encryptedKey && this.keys.open(row.encryptedKey, row);
    if (row.encryptedKey && !key) {
      this.#logger.warn({ deployment: row.id }, "The saved key cannot be opened. Add it again.");
    }
    const deployment = createDeployment(row, platform, key);
    // One for all, because it remembers for a moment whether the server runs.
    return platform.id === LOCAL ? { ...deployment, adapter: this.localAdapter } : deployment;
  }

  /** The first use in this process saves the local AI. */
  async prepare(): Promise<void> {
    if (this.#localIsSaved) return;
    await saveLocal(this.database.client, this.#local, this.#localModel);
    this.#localIsSaved = true;
  }
}
