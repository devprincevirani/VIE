import type { PrismaClient } from "../../../generated/prisma/client.js";
import type { Deployment } from "../deployment.js";

/** Writes the deployment and its model as the settings describe them now, and returns its ID. */
export async function saveDeployment(
  client: PrismaClient,
  deployment: Deployment,
): Promise<string> {
  const { provider, name: modelName, license } = deployment.model;
  const modelDetails = { license, capabilities: deployment.tasks };
  const { id: modelId } = await client.model.upsert({
    where: { provider_name: { provider, name: modelName } },
    create: { provider, name: modelName, ...modelDetails },
    update: modelDetails,
    select: { id: true },
  });

  const details = {
    modelId,
    modelIdentifier: deployment.modelIdentifier,
    hosting: deployment.hosting,
    endpoint: deployment.endpoint,
    credentialRef: deployment.credentialRef,
    customerPhotosAllowed: deployment.customerPhotosAllowed,
    inputPriceMicros: deployment.inputPriceMicros,
    outputPriceMicros: deployment.outputPriceMicros,
    requestsPerMinute: deployment.requestsPerMinute,
    maxRunningCalls: deployment.maxRunningCalls,
  };
  const { id } = await client.modelDeployment.upsert({
    where: { name: deployment.name },
    create: { name: deployment.name, ...details },
    update: details,
    select: { id: true },
  });
  return id;
}
