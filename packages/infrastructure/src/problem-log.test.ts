import { Logger } from "@nestjs/common";
import { expect, it } from "vitest";
import { ProblemLog } from "./problem-log.js";
import { collectLogs } from "./test-support.js";

it("writes one line when a problem starts and one when it is over, every time", () => {
  const logs = collectLogs();
  const problems = new ProblemLog(new Logger("Test"), "Sending");
  problems.worked();
  for (let round = 0; round < 2; round++) {
    problems.failed(new Error("down"));
    problems.failed(new Error("still down"));
    problems.worked();
    problems.worked();
  }
  expect(logs.map(({ level, text }) => `${level}: ${text}`)).toEqual([
    "error: Sending failed. Trying again.",
    "log: Sending works again.",
    "error: Sending failed. Trying again.",
    "log: Sending works again.",
  ]);
});
