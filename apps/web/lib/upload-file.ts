import { problemSchema, type UploadTarget } from "@vie/contracts";
import { ApiError, unreachable } from "./api";
import { parseJson } from "./ask-for-json";

/** An upload may take minutes, so only an upload that stands still is stopped. */
export const STALLED_AFTER_MS = 30_000;

/** Sends the file and reports how much has left, from 0 to 1. fetch cannot report this. */
export function uploadFile(
  file: File,
  target: UploadTarget,
  options: { onProgress: (share: number) => void; signal: AbortSignal },
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout>;

    const finish = (result: () => void) => {
      clearTimeout(timer);
      options.signal.removeEventListener("abort", cancel);
      result();
    };
    const fail = (error: Error) => {
      finish(() => {
        reject(error);
      });
    };
    const cancel = () => {
      fail(options.signal.reason as Error);
      request.abort();
    };
    const waitForProgress = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        fail(new ApiError("The upload stopped. Check the connection and try again.", "no_answer"));
        request.abort();
      }, STALLED_AFTER_MS);
    };

    request.upload.onprogress = (event) => {
      waitForProgress();
      if (event.lengthComputable) options.onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        finish(resolve);
        return;
      }
      const problem = problemSchema.safeParse(parseJson(request.responseText));
      // The person never saw this link. The next try gets a new one.
      if (problem.success && problem.data.code === "unauthorized") {
        fail(new ApiError("The upload waited too long. Press Analyze again.", "unauthorized"));
        return;
      }
      fail(
        problem.success
          ? new ApiError(problem.data.detail, problem.data.code, problem.data.request_id)
          : unreachable(),
      );
    };
    request.onerror = () => {
      fail(unreachable());
    };

    if (options.signal.aborted) {
      reject(options.signal.reason as Error);
      return;
    }
    options.signal.addEventListener("abort", cancel, { once: true });
    request.open(target.method, target.url);
    for (const [name, value] of Object.entries(target.headers)) {
      request.setRequestHeader(name, value);
    }
    waitForProgress();
    request.send(file);
  });
}
