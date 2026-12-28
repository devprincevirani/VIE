import { Injectable } from "@nestjs/common";
import type { ChangeAiModelRequest, CreateAiModelRequest, FindModelsRequest } from "@vie/contracts";
import { ProblemException } from "@vie/service-kit";
import { ModelError, type VisionModelAdapter } from "../../adapters/index.js";
import { Database, type DatabaseTransaction } from "../../infrastructure/index.js";
import {
  activateRow,
  createRow,
  describeModel,
  findRow,
  hasActiveRow,
  lockDeployments,
} from "./data/deployments.js";
import { createAdapter, type Deployment, nameOf } from "./deployment.js";
import { Deployments } from "./deployments.js";
import { LOCAL, type Platform } from "./platforms.js";
import { readAddress } from "./address.js";

/** Core waits 20 seconds. */
const PLATFORM_TIMEOUT_MS = 15_000;

/** What a person does on the page "AI models". Nothing is saved before the platform accepts it. */
@Injectable()
export class ChangeDeployments {
  constructor(
    private readonly deployments: Deployments,
    private readonly database: Database,
  ) {}

  /** The models on a platform that is not saved yet. */
  async findModels(request: FindModelsRequest): Promise<string[]> {
    const { platform, address, key } = this.#readPlace(request);
    return this.#ask(platform, address, createAdapter(platform, { address, key, model: "" }));
  }

  /** The models on the platform of a saved AI. */
  async findModelsOf(id: string): Promise<string[]> {
    const { platform, address, adapter } = await this.#get(id);
    return this.#ask(platform, address, adapter);
  }

  /** The first AI is active at once, so a person can use VIE without another step. */
  async add(request: CreateAiModelRequest): Promise<Deployment> {
    const { platform, address, key } = this.#readPlace(request);
    const { model } = request;
    await this.#check(platform, address, model, key);
    const encryptedKey = key
      ? this.deployments.keys.lock(key, { platform: platform.id, endpoint: address })
      : null;
    // Where there is a local AI, it is the first one.
    await this.deployments.prepare();
    const row = await this.#change(async (tx) => {
      const created = await createRow(tx, { platform, model, address, encryptedKey });
      const hasActive = await hasActiveRow(tx, this.deployments.offered);
      return hasActive ? created : activateRow(tx, created.id);
    });
    return this.deployments.open(row);
  }

  async change(id: string, { model, key }: ChangeAiModelRequest): Promise<Deployment> {
    const saved = await this.#get(id);
    const { platform, address } = saved;
    if (platform.id === LOCAL) {
      throw new ProblemException("conflict", "The local AI comes with VIE and cannot be changed.");
    }
    const newModel = model ?? saved.modelIdentifier;
    if (key || !platform.needsKey) await this.#check(platform, address, newModel, key ?? null);
    else await this.#checkModel(platform, address, newModel, saved.adapter);
    const row = await this.#change(async (tx) => {
      if (!(await findRow(tx, this.deployments.offered, id))) throw notFound();
      return tx.modelDeployment.update({
        where: { id },
        data: {
          ...(await describeModel(tx, platform, newModel)),
          ...(key && {
            encryptedKey: this.deployments.keys.lock(key, {
              platform: platform.id,
              endpoint: address,
            }),
          }),
        },
      });
    });
    return this.deployments.open(row);
  }

  async activate(id: string): Promise<Deployment> {
    await this.deployments.prepare();
    const row = await this.#change(async (tx) => {
      if (!(await findRow(tx, this.deployments.offered, id))) throw notFound();
      return activateRow(tx, id);
    });
    return this.deployments.open(row);
  }

  /** Erases the key. The row stays, because calls belong to it. */
  async delete(id: string): Promise<void> {
    await this.#change(async (tx) => {
      const row = await findRow(tx, this.deployments.offered, id);
      if (!row) throw notFound();
      if (row.platform === LOCAL) {
        throw new ProblemException(
          "conflict",
          "The local AI comes with VIE and cannot be deleted.",
        );
      }
      if (row.isActive) {
        throw new ProblemException("conflict", "VIE uses this AI now. Use another one first.");
      }
      await tx.modelDeployment.update({
        where: { id },
        data: { encryptedKey: null, deletedAt: new Date() },
      });
    });
  }

  async #get(id: string): Promise<Deployment> {
    const deployment = await this.deployments.find(id);
    if (!deployment) throw notFound();
    return deployment;
  }

  #change<T>(work: (tx: DatabaseTransaction) => Promise<T>): Promise<T> {
    return this.database.client.$transaction(async (tx) => {
      await lockDeployments(tx);
      return work(tx);
    });
  }

  #readPlace(request: FindModelsRequest): {
    platform: Platform;
    address: string | null;
    key: string | null;
  } {
    const platform = this.deployments.getPlatform(request.platform);
    if (platform.id === LOCAL) throw invalid("platform", "The local AI is already there.");
    if (platform.needsKey && !request.key) throw invalid("key", "Paste the key.");
    const key = platform.needsKey ? (request.key ?? null) : null;
    if (platform.url !== null) return { platform, address: null, key };
    const address = readAddress(request.address ?? "");
    if ("problem" in address) throw invalid("address", address.problem);
    return { platform, address: address.url, key };
  }

  #check(
    platform: Platform,
    address: string | null,
    model: string,
    key: string | null,
  ): Promise<void> {
    const adapter = createAdapter(platform, { address, model, key });
    return this.#checkModel(platform, address, model, adapter);
  }

  async #checkModel(
    platform: Platform,
    address: string | null,
    model: string,
    adapter: VisionModelAdapter,
  ): Promise<void> {
    if (platform.refused?.names.test(model)) throw invalid("model", platform.refused.reason);
    const models = await this.#ask(platform, address, adapter);
    // Ollama adds ":latest" to a name without a version.
    if (models.includes(model) || models.includes(`${model}:latest`)) return;
    const name = nameOf(platform, address);
    throw invalid("model", `${name} has no model with this name. Choose one from the list.`);
  }

  async #ask(
    platform: Platform,
    address: string | null,
    adapter: VisionModelAdapter,
  ): Promise<string[]> {
    try {
      const models = await adapter.listModels(AbortSignal.timeout(PLATFORM_TIMEOUT_MS));
      return models.filter((model) => !platform.refused?.names.test(model));
    } catch (error) {
      if (!(error instanceof ModelError)) throw error;
      throw explain(error, platform, nameOf(platform, address));
    }
  }
}

const invalid = (path: string, message: string): ProblemException =>
  new ProblemException("invalid_request", "Some fields are not valid.", [{ path, message }]);

const notFound = (): ProblemException =>
  new ProblemException("not_found", "There is no saved AI with this ID.");

/** Says which field is wrong, or that the platform has a problem. */
function explain({ type }: ModelError, platform: Platform, name: string): ProblemException {
  if (type === "invalid_credentials") {
    return invalid("key", `${name} does not accept this key. Copy it again.`);
  }
  if (type === "rate_limited") {
    return new ProblemException(
      "service_unavailable",
      `${name} has reached its limit. Try again later.`,
    );
  }
  if (platform.url === null) {
    return invalid("address", `${name} did not answer with a list of models. Check the address.`);
  }
  if (platform.ai === "local") {
    return new ProblemException(
      "service_unavailable",
      `${name} is not running on this computer. Start it and try again.`,
    );
  }
  return new ProblemException("service_unavailable", `${name} did not answer. Try again.`);
}
