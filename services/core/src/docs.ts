import type { NestExpressApplication } from "@nestjs/platform-express";
import { DocumentBuilder, type SchemaObject, SwaggerModule } from "@nestjs/swagger";
import { PROBLEM_CONTENT_TYPE, problemSchema } from "@vie/contracts";
import { z } from "zod";

/** Serves the documentation at /api/docs and the OpenAPI file at /api/docs-json. */
export function setUpDocs(app: NestExpressApplication): void {
  // Zod types its result as general JSON Schema, which allows more than OpenAPI does.
  const problem = z.toJSONSchema(problemSchema, { target: "openapi-3.0" }) as SchemaObject;
  const config = new DocumentBuilder()
    .setTitle("VIE API")
    .setDescription(
      "Log in with POST /api/v1/auth/login first. Your browser then sends the cookie by itself. A User gets only their own photos and results, and 403 at an address that is only for an admin.",
    )
    .setVersion("1")
    .addGlobalResponse({
      status: "default",
      description: "Any error, in the RFC 9457 format.",
      content: { [PROBLEM_CONTENT_TYPE]: { schema: problem } },
    })
    .build();

  SwaggerModule.setup("api/docs", app, () => SwaggerModule.createDocument(app, config), {
    raw: ["json"],
    customSiteTitle: "VIE API",
  });
}
