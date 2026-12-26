import {
  type AiModel,
  aiModelSchema,
  type AiPlatform,
  availableModelsSchema,
  changeAiModelRequestSchema,
  createAiModelRequestSchema,
  findModelsRequestSchema,
} from "@vie/contracts";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, getJson, LONG_TIME_LIMIT_MS, sendJson } from "../../lib/api";
import { OUTLINE_BUTTON, SOLID_BUTTON, TEXT_LINK } from "../../lib/buttons";
import { whereThePhotoGoes } from "./describe-ai";
import { FormField, INPUT } from "./form-field";
import { ModelField } from "./model-field";

type FieldName = "platform" | "address" | "key" | "model";
/** "form" is for what belongs to no field. */
type Errors = Partial<Record<FieldName | "form", string | undefined>>;

interface AiFormProps {
  platforms: AiPlatform[];
  /** The saved AI to change, or null for a new one. */
  ai: AiModel | null;
  onSaved: (ai: AiModel) => void;
  onCancel: () => void;
}

/** Adds an AI, or changes the model and the key of a saved one. */
export function AiForm({ platforms, ai, onSaved, onCancel }: AiFormProps) {
  const [platformId, setPlatformId] = useState(ai?.platform ?? "");
  const [address, setAddress] = useState("");
  const [key, setKey] = useState("");
  const [model, setModel] = useState(ai?.model ?? "");
  const [models, setModels] = useState<string[] | null>(null);
  const [work, setWork] = useState<"finding" | "saving" | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const form = useRef<HTMLFormElement>(null);
  const running = useRef<AbortController | null>(null);

  const platform = platforms.find(({ id }) => id === platformId);
  const needsKey = platform?.needs_key ?? false;
  // The address of a saved AI stays, so its key never goes elsewhere.
  const needsAddress = ai === null && platform?.needs_address === true;
  const name = ai?.platform_name ?? (needsAddress ? "this platform" : (platform?.name ?? ""));
  const keepsKey = ai?.has_key === true && key.trim() === "";
  const isSaving = work === "saving";

  useEffect(() => {
    form.current?.querySelector<HTMLElement>("select, input")?.focus();
    return () => {
      running.current?.abort();
    };
  }, []);

  const choosePlatform = (id: string) => {
    running.current?.abort();
    setPlatformId(id);
    // A key belongs to one platform. It must not go to the next one.
    setKey("");
    setAddress("");
    setModel("");
    setModels(null);
    setWork(null);
    setErrors({});
  };

  const clearError = (field: FieldName) => {
    setErrors((before) => ({ ...before, [field]: undefined, form: undefined }));
  };

  /** The keyboard goes to the first field that is wrong. */
  const showErrors = (next: Errors) => {
    flushSync(() => {
      setErrors(next);
    });
    form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  };

  /** Puts each message at its field, and the others above the button. */
  const sortErrors = (found: { path: string; message: string }[]): Errors => {
    const shown: FieldName[] = ["model"];
    if (ai === null) shown.push("platform");
    if (needsAddress) shown.push("address");
    if (needsKey) shown.push("key");
    const sorted: Errors = {};
    for (const { path, message } of found) {
      sorted[shown.find((field) => field === path) ?? "form"] ??= message;
    }
    return sorted;
  };

  /** Checks what the person typed. Shows what is wrong and returns null, or returns the body. */
  const check = <T,>(
    schema: {
      safeParse: (
        value: unknown,
      ) =>
        | { success: true; data: T }
        | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
    },
    value: unknown,
  ): T | null => {
    const result = schema.safeParse(value);
    const found = result.success
      ? []
      : result.error.issues.map(({ path, message }) => ({ path: String(path[0]), message }));
    if (needsAddress && address.trim() === "") {
      found.unshift({ path: "address", message: "Write the address." });
    }
    if (result.success && found.length === 0) return result.data;
    showErrors(sortErrors(found));
    return null;
  };

  const run = async (next: "finding" | "saving", task: (signal: AbortSignal) => Promise<void>) => {
    const request = new AbortController();
    running.current = request;
    setErrors({});
    setWork(next);
    try {
      await task(request.signal);
    } catch (error) {
      if (request.signal.aborted) return;
      const known = error instanceof ApiError ? error : null;
      showErrors(
        known && known.errors.length > 0
          ? sortErrors(known.errors)
          : { form: known?.message ?? "Something went wrong. Try again." },
      );
    }
    if (!request.signal.aborted) setWork(null);
  };

  const findModels = async () => {
    if (work !== null || !platform) return;
    const body = keepsKey
      ? null
      : check(findModelsRequestSchema, {
          platform: platform.id,
          key: needsKey ? key : undefined,
          address: platform.needs_address ? (ai?.address ?? address) : undefined,
        });
    if (body === null && !keepsKey) return;
    setModels(null);
    await run("finding", async (signal) => {
      const timeLimitMs = LONG_TIME_LIMIT_MS;
      const found = keepsKey
        ? await getJson(
            `/api/v1/ai-models/${ai.id}/available`,
            availableModelsSchema,
            signal,
            timeLimitMs,
          )
        : await sendJson("/api/v1/ai-models/available", availableModelsSchema, {
            body,
            signal,
            timeLimitMs,
          });
      // The person may already have chosen another platform.
      signal.throwIfAborted();
      const suggested = found.models.filter((item) => item === platform.suggested_model);
      setModels([...new Set([...suggested, ...found.models])]);
      const [first] = suggested;
      if (first !== undefined) setModel((before) => (before.trim() === "" ? first : before));
    });
  };

  const save = async () => {
    if (work !== null || !platform) return;
    const newKey = needsKey && !keepsKey ? key : undefined;
    const request = ai
      ? { method: "PATCH" as const, path: `/api/v1/ai-models/${ai.id}` }
      : { method: "POST" as const, path: "/api/v1/ai-models" };
    const body = ai
      ? check(changeAiModelRequestSchema, { model, key: newKey })
      : check(createAiModelRequestSchema, {
          platform: platform.id,
          key: newKey,
          address: needsAddress ? address : undefined,
          model,
        });
    if (body === null) return;
    if (ai && body.model === ai.model && body.key === undefined) {
      onCancel();
      return;
    }
    await run("saving", async (signal) => {
      const saved = await sendJson(request.path, aiModelSchema, {
        method: request.method,
        body,
        signal,
        timeLimitMs: LONG_TIME_LIMIT_MS,
      });
      setKey("");
      onSaved(saved);
    });
  };

  /** Enter in the key or the address goes on to the models. Saving comes after that. */
  const findOnEnter = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void findModels();
  };

  return (
    <form
      ref={form}
      noValidate
      aria-label={ai ? `Change ${name}` : "Add AI"}
      className="grid max-w-[36rem] grid-cols-1 gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {ai === null && (
        <FormField
          label="Platform"
          error={errors.platform}
          hint={
            platform &&
            `${whereThePhotoGoes(platform.ai, name)}${platform.ai === "online" ? " With a free key, use only test photos without people, addresses or documents." : ""}`
          }
        >
          {(control) => (
            <select
              {...control}
              value={platformId}
              disabled={isSaving}
              className={`${INPUT} cursor-pointer`}
              onChange={(event) => {
                choosePlatform(event.target.value);
              }}
            >
              <option value="" disabled>
                Choose a platform
              </option>
              {platforms.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          )}
        </FormField>
      )}

      {needsAddress && (
        <FormField
          label="Address"
          error={errors.address}
          hint="It starts with https://, such as https://ai.example.com/v1."
        >
          {(control) => (
            <input
              {...control}
              type="url"
              value={address}
              autoComplete="off"
              spellCheck={false}
              className={INPUT}
              onKeyDown={findOnEnter}
              onChange={(event) => {
                setAddress(event.target.value);
                // They came from the other address. An answer may still be on its way.
                if (work === "finding") {
                  running.current?.abort();
                  setWork(null);
                }
                setModels(null);
                clearError("address");
              }}
            />
          )}
        </FormField>
      )}

      {needsKey && platform && (
        <FormField
          label={ai?.has_key ? "New key" : "Key"}
          error={errors.key}
          hint={
            <>
              {ai?.has_key && <p>The saved key stays when this is empty.</p>}
              <p>VIE saves a key encrypted and never shows it again.</p>
              {platform.key_page !== null && (
                <a href={platform.key_page} target="_blank" rel="noreferrer" className={TEXT_LINK}>
                  Get a key from {name} (new tab)
                </a>
              )}
            </>
          }
        >
          {(control) => (
            // No name, so the browser itself can never put the key in an address.
            <input
              {...control}
              type="password"
              value={key}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              className={INPUT}
              onKeyDown={findOnEnter}
              onChange={(event) => {
                setKey(event.target.value);
                clearError("key");
              }}
            />
          )}
        </FormField>
      )}

      {platform && (
        <>
          <div>
            <button
              type="button"
              aria-disabled={work !== null}
              onClick={() => void findModels()}
              className={OUTLINE_BUTTON}
            >
              Find models
            </button>
            <div role="status">
              {(work === "finding" || models !== null) && (
                <p className="pt-2 text-small">
                  {models === null
                    ? `Asking ${name} for its models…`
                    : describeCount(models.length)}
                </p>
              )}
            </div>
          </div>
          <ModelField
            key={platform.id}
            model={model}
            models={models}
            suggested={platform.suggested_model}
            error={errors.model}
            onChange={(next) => {
              setModel(next);
              clearError("model");
            }}
          />
        </>
      )}

      <div>
        <div role="alert">
          {errors.form !== undefined && (
            <p className="mb-4 rounded-control bg-bad-band p-4 text-bad-ink wrap-anywhere">
              {errors.form}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-3">
          {platform && (
            <button type="submit" aria-disabled={work !== null} className={SOLID_BUTTON}>
              {isSaving ? "Saving…" : ai ? "Save changes" : "Save AI"}
            </button>
          )}
          <button
            type="button"
            aria-disabled={isSaving}
            onClick={() => {
              if (!isSaving) onCancel();
            }}
            className={OUTLINE_BUTTON}
          >
            Cancel
          </button>
        </div>
        <div role="status">
          {isSaving && (
            <p className="pt-2 text-small">
              Checking {needsKey ? "the key and the model" : "the model"} with {name}. This can take
              a few seconds.
            </p>
          )}
        </div>
      </div>
    </form>
  );
}

function describeCount(count: number): string {
  if (count === 0) return "There are no models here yet. You can type a name.";
  return `Found ${count === 1 ? "1 model" : `${count} models`}. Not every model can read photos.`;
}
