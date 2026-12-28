import { StandardSchemaValidationPipe } from "@nestjs/common";
import { ProblemException } from "./problem-exception.js";

/** Checks every parameter that has a Zod schema, such as `@Body({ schema: createProfileSchema })`. */
export function createValidationPipe(): StandardSchemaValidationPipe {
  return new StandardSchemaValidationPipe({
    exceptionFactory: (issues) =>
      new ProblemException(
        "invalid_request",
        "Some fields are not valid.",
        issues.map(({ path = [], message }) => ({
          path: path.map((part) => String(typeof part === "object" ? part.key : part)).join("."),
          message,
        })),
      ),
  });
}
