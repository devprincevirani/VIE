import { Inject, Injectable, Logger } from "@nestjs/common";
import { ProblemException } from "@vie/service-kit";
import { z } from "zod";
import type { ModelState, VisionModelAdapter } from "../../adapters/index.js";
import type { ModelDeployment } from "../../generated/prisma/client.js";
import { AI_OPTIONS, type AiOptions, Database } from "../../infrastructure/index.js";
import { findRow, listRows, listRowsWithSteps, saveLocal } from "./data/deployments.js";
import { createAdapter, createDeployment, type Deployment } from "./deployment.js";
import { createPlatforms, LOCAL, LOCAL_MODELS, type Platform } from "./platforms.js";
import { KeyLock } from "./keys.js";

export type QueueLimits = Pick<Deployment, "queue" | "requestsPerMinute" | "maxRunningCalls">;

/** The saved AIs. Every question reads the database, so a change works at once in every process. */
@Injectable()
export class Deployments {
  readonly platforms: Platform[];
  /** The IDs of these platforms. */
  readonly offered: string[];
  readonly keys: KeyLock;
  /**
   * By model. One for all, because it remembers for a moment whether the server runs. Empty when
   * this VIE has no local AI.
   */
  readonly #localAdapters: Map<string, VisionModelAdapter>;
  readonly #logger = new Logger(Deployments.name);
  readonly #local: Platform | undefined;
  /** Set when the local AIs are saved. */
  #localQueue: string | null = null;

  constructor(
    @Inject(AI_OPTIONS) options: AiOptions,
    private readonly database: Database,
  ) {
    this.platforms = createPlatforms(options);
    this.keys = new KeyLock(options.AI_KEYS_SECRET);
    this.offered = this.platforms.map(({ id }) => id);
    const local = this.platforms.find(({ id }) => id === LOCAL);
    this.#local = local;
    this.#localAdapters = new Map(
      local &&
        LOCAL_MODELS.map((model) => [
          model,
          createAdapter(local, { address: null, model, key: null }),
        ]),
    );
  }

  async list(): Promise<Deployment[]> {
    await this.prepare();
    return (await listRows(this.database.client, this.offered)).map((row) => this.open(row));
  }

  /** null when nobody saved it, or when it was deleted. */
  async find(id: string): Promise<Deployment | null> {
    await this.prepare();
    const row = z.uuid().safeParse(id).success
      ? await findRow(this.database.client, this.offered, id)
      : null;
    return row && this.open(row);
  }

  /** What the queues need, for every AI that steps can wait for. */
  async listQueues(): Promise<QueueLimits[]> {
    await this.prepare();
    const rows = await listRowsWithSteps(this.database.client, this.offered);
    return rows.map((row) => ({ ...row, queue: this.#queueOf(row) }));
  }

  /** Works without the database. Empty when this VIE has no local AI. */
  findLocalStates(): Promise<ModelState[]> {
    return Promise.all([...this.#localAdapters.values()].map((adapter) => adapter.findState()));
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
    const adapter = platform.id === LOCAL && this.#localAdapters.get(row.modelIdentifier);
    return { ...deployment, queue: this.#queueOf(row), ...(adapter && { adapter }) };
  }

  /** The first use in this process saves the local AIs. */
  async prepare(): Promise<void> {
    if (!this.#local) return;
    this.#localQueue ??= await saveLocal(this.database.client, this.#local);
  }

  /**
   * One queue for each AI, but only one for all local AIs. This computer has room for one of their
   * models, so two photos at once would push each other out of memory.
   */
  #queueOf({ id, platform }: ModelDeployment): string {
    return platform === LOCAL ? (this.#localQueue ?? id) : id;
  }
}
