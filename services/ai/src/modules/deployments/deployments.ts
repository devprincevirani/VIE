import { Inject, Injectable } from "@nestjs/common";
import { AI_OPTIONS, type AiOptions, Database } from "../../infrastructure/index.js";
import { saveDeployment } from "./data/save-deployment.js";
import { createDeployments, type Deployment } from "./deployment.js";

/** Every deployment that the settings describe. */
@Injectable()
export class Deployments {
  readonly all: Deployment[];
  readonly #ids = new Map<string, string>();

  constructor(
    @Inject(AI_OPTIONS) options: AiOptions,
    private readonly database: Database,
  ) {
    this.all = createDeployments(options);
  }

  find(name: string): Deployment | undefined {
    return this.all.find((deployment) => deployment.name === name);
  }

  /** The ID in the database. The first use in this process also saves the deployment there. */
  async getId(deployment: Deployment): Promise<string> {
    const known = this.#ids.get(deployment.name);
    if (known) return known;
    const id = await saveDeployment(this.database.client, deployment);
    this.#ids.set(deployment.name, id);
    return id;
  }
}
