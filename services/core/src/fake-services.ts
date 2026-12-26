import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import {
  type CreateImageRequest,
  type DeploymentsResponse,
  type Image,
  INTERNAL_TOKEN_HEADER,
  type ProblemCode,
} from "@vie/contracts";
import { verifyInternalToken } from "@vie/infrastructure";

/** Small copies of the Image and AI services, together on one address. Only for tests. */
export interface FakeServices {
  url: string;
  images: Map<string, Image>;
  deployments: DeploymentsResponse["deployments"];
  addImage(changes?: Partial<Image>): Image;
  /** When set, every request gets this error. */
  problem: { status: number; code: ProblemCode; detail: string } | null;
  /** Runs right after an answer about a photo. */
  afterImageAnswer: (image: Image) => void;
  stop(): Promise<void>;
}

export async function startFakeServices(secret: string): Promise<FakeServices> {
  const server = createServer((request, response) => {
    const answer = (status: number, body: unknown): void => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    const answerProblem = (status: number, code: ProblemCode, detail: string): void => {
      answer(status, { type: "about:blank", title: code, status, code, detail, request_id: "x" });
    };
    void text(request).then((body) => {
      const path = request.url ?? "";
      if (path === "/health/ready") {
        answer(fake.problem?.status ?? 200, {});
        return;
      }
      const service = path.startsWith("/internal/v1/images") ? "image" : "ai";
      const token = String(request.headers[INTERNAL_TOKEN_HEADER]);
      if (!verifyInternalToken(secret, token, service)) {
        answerProblem(401, "unauthorized", "Wrong token");
        return;
      }
      if (fake.problem) {
        answerProblem(fake.problem.status, fake.problem.code, fake.problem.detail);
        return;
      }
      if (service === "ai") {
        answer(200, { deployments: fake.deployments });
        return;
      }
      const [id, action] = path.split("/").slice(4);
      if (!id) {
        const { file_name } = JSON.parse(body) as CreateImageRequest;
        const image = fake.addImage({ file_name, status: "waiting_for_upload" });
        const upload = {
          url: `/files/${image.id}`,
          method: "PUT",
          headers: {},
          expires_at: new Date().toISOString(),
        };
        answer(201, { image, upload });
        return;
      }
      const image = fake.images.get(id);
      if (!image) {
        answerProblem(404, "not_found", "There is no photo with this ID.");
        return;
      }
      if (request.method === "DELETE") {
        fake.images.delete(id);
        response.writeHead(204).end();
        return;
      }
      if (action === "complete") image.status = "processing";
      answer(200, image);
      fake.afterImageAnswer(image);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const fake: FakeServices = {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    images: new Map(),
    deployments: [
      {
        name: "local",
        ai: "local",
        model: "LFM3-VL 2B",
        available: true,
        unavailable_reason: null,
        tasks: ["detect"],
      },
      {
        name: "gemini",
        ai: "online",
        model: "Gemini Flash-Lite",
        available: false,
        unavailable_reason: "no_key",
        tasks: ["detect"],
      },
    ],
    addImage: (changes = {}) => {
      const image: Image = {
        id: randomUUID(),
        status: "ready",
        file_name: "kitchen.jpg",
        width: 800,
        height: 600,
        rejected_reason: null,
        display_url: null,
        thumbnail_url: null,
        created_at: new Date().toISOString(),
        ...changes,
      };
      fake.images.set(image.id, image);
      return image;
    },
    problem: null,
    afterImageAnswer: () => undefined,
    stop: () =>
      new Promise((resolve) => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      }),
  };
  return fake;
}
