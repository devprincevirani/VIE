"use client";

import { type AiModel, aiModelSchema, type AiPlatform } from "@vie/contracts";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, sendJson } from "../../lib/api";
import { OUTLINE_BUTTON, SOLID_BUTTON } from "../../lib/buttons";
import { DeleteButton } from "../../lib/delete-button";
import { AiForm } from "./ai-form";
import { describeAiProblem, fullName, isBuiltIn, whereThePhotoGoes } from "./describe-ai";
import { useAiModels, useRepeat } from "./use-ai-models";

export function AiModelsPage() {
  const { answer, problem, askAgain, change } = useAiModels();
  const [isAdding, setIsAdding] = useState(false);
  const [newest, setNewest] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeBox = useRef<HTMLDivElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  // A missing key changes only on this page. The other reasons go away by themselves.
  const canRecover = answer?.items.some(
    ({ available, unavailable_reason }) => !available && unavailable_reason !== "no_key",
  );
  useRepeat(problem !== null || canRecover === true, askAgain);

  /** Shows the new list and says what happened. The keyboard goes on at the row that changed. */
  const show = (text: string, update: (items: AiModel[]) => AiModel[], row: AiModel | null) => {
    flushSync(() => {
      change(update);
      setNotice(text);
    });
    const target = row ? document.getElementById(rowId(row)) : noticeBox.current;
    target?.focus();
    void askAgain();
  };

  const added = (ai: AiModel) => {
    setIsAdding(false);
    setNewest(ai.id);
    show(
      `${fullName(ai)} is saved. Press "Use this" to use it for new photos.`,
      (items) => [...items.filter(({ id }) => id !== ai.id), ai],
      ai,
    );
  };

  return (
    <main className="mx-auto max-w-page px-5 pt-4 pb-12 sm:px-8 sm:pt-8">
      <h1 className="text-title font-bold">AI models</h1>
      <p className="pt-1 pb-6 text-ink-soft">
        Add an AI from any platform, and choose which one looks at your new photos.
      </p>

      <div ref={noticeBox} role="status" tabIndex={-1} className="rounded-control">
        {notice !== null && (
          <p className="mb-6 rounded-control bg-ok-band p-4 text-ok-ink wrap-anywhere">{notice}</p>
        )}
        {answer === null && problem === null && <p>Loading…</p>}
      </div>
      {problem !== null && (
        <p role="alert" className="pb-6 text-bad">
          {problem} Trying again.
        </p>
      )}

      {answer && (
        <>
          <ul role="list" className="border-t border-line">
            {answer.items.map((ai) => (
              <Row
                key={ai.id}
                ai={ai}
                platforms={answer.platforms}
                isNewest={ai.id === newest}
                onUsed={(used) => {
                  show(
                    `VIE now uses ${fullName(used)} for new photos.`,
                    (items) =>
                      items.map((item) =>
                        item.id === used.id ? used : { ...item, is_active: false },
                      ),
                    used,
                  );
                }}
                onChanged={(changed) => {
                  show(
                    `The changes to ${fullName(changed)} are saved.`,
                    (items) => items.map((item) => (item.id === changed.id ? changed : item)),
                    changed,
                  );
                }}
                onDeleted={() => {
                  show(
                    `${fullName(ai)} was deleted.`,
                    (items) => items.filter(({ id }) => id !== ai.id),
                    null,
                  );
                }}
                onRefused={() => void askAgain()}
              />
            ))}
          </ul>
          {isAdding ? (
            <section aria-labelledby="add-ai" className="pt-8">
              <h2 id="add-ai" className="pb-4 text-title font-bold">
                Add AI
              </h2>
              <AiForm
                platforms={answer.platforms}
                ai={null}
                onSaved={added}
                onCancel={() => {
                  flushSync(() => {
                    setIsAdding(false);
                  });
                  addButton.current?.focus();
                }}
              />
            </section>
          ) : (
            <button
              ref={addButton}
              type="button"
              // After adding one, the next step is "Use this" in the list.
              className={`mt-6 ${newest === null ? SOLID_BUTTON : OUTLINE_BUTTON}`}
              onClick={() => {
                setNotice(null);
                setIsAdding(true);
              }}
            >
              Add AI
            </button>
          )}
        </>
      )}
    </main>
  );
}

const rowId = ({ id }: AiModel) => `ai-${id}`;

interface RowProps {
  ai: AiModel;
  platforms: AiPlatform[];
  /** Just added, so using it is the next step. */
  isNewest: boolean;
  onUsed: (ai: AiModel) => void;
  onChanged: (ai: AiModel) => void;
  onDeleted: () => void;
  /** VIE did not accept a change. The list on this page may be old. */
  onRefused: () => void;
}

function Row({ ai, platforms, isNewest, onUsed, onChanged, onDeleted, onRefused }: RowProps) {
  const [isChanging, setIsChanging] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const problem = describeAiProblem(ai);
  const canChange = !isBuiltIn(ai);
  const label = <span className="sr-only">: {fullName(ai)}</span>;

  const use = async () => {
    if (isSwitching) return;
    setIsSwitching(true);
    setFailure(null);
    try {
      onUsed(
        await sendJson("/api/v1/ai-models/active", aiModelSchema, {
          method: "PUT",
          body: { id: ai.id },
        }),
      );
    } catch (error) {
      setFailure(error instanceof ApiError ? error.message : "VIE did not answer.");
      onRefused();
    }
    setIsSwitching(false);
  };

  return (
    <li className="border-b border-line py-5">
      <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-3">
        <div className="min-w-0 flex-1 basis-72 wrap-anywhere">
          <h2 id={rowId(ai)} tabIndex={-1} className="rounded-code">
            <span className="text-lead font-semibold">{ai.platform_name}</span>{" "}
            <span className="block">{ai.model_name}</span>
          </h2>
          <p className="text-ink-soft">{whereThePhotoGoes(ai.ai, ai.platform_name)}</p>
          {isBuiltIn(ai) ? (
            <p className="text-ink-soft">It comes with VIE and always stays.</p>
          ) : (
            ai.is_active && <p className="text-ink-soft">To delete it, use another AI first.</p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {ai.is_active ? (
            <InUse />
          ) : (
            <button
              type="button"
              aria-disabled={isSwitching}
              onClick={() => void use()}
              className={isNewest ? SOLID_BUTTON : OUTLINE_BUTTON}
            >
              {isSwitching ? "Changing…" : "Use this"}
              {label}
            </button>
          )}
          {canChange && (
            <button
              ref={changeButton}
              type="button"
              aria-expanded={isChanging}
              onClick={() => {
                setIsChanging(!isChanging);
              }}
              className={OUTLINE_BUTTON}
            >
              Change{label}
            </button>
          )}
          {canChange && !ai.is_active && (
            <DeleteButton
              thing="AI"
              name={fullName(ai)}
              path={`/api/v1/ai-models/${ai.id}`}
              onDeleted={onDeleted}
            >
              VIE deletes {fullName(ai)}
              {ai.has_key && " and its key"}. You cannot undo this. Photos that still wait for this
              AI will fail. Its results stay.
            </DeleteButton>
          )}
        </div>
      </div>
      <div role="status">
        {problem && (
          <p className="mt-4 rounded-control bg-warn-band p-4 text-warn-ink wrap-anywhere">
            <strong className="font-semibold">{problem.title}</strong>{" "}
            {ai.unavailable_reason === "no_key" ? 'Press "Change" to add one.' : problem.advice}
          </p>
        )}
      </div>
      <div role="alert">{failure !== null && <p className="pt-3 text-bad">{failure}</p>}</div>
      {isChanging && (
        <div className="pt-6">
          <AiForm
            platforms={platforms}
            ai={ai}
            onSaved={(changed) => {
              setIsChanging(false);
              onChanged(changed);
            }}
            onCancel={() => {
              setIsChanging(false);
              changeButton.current?.focus();
            }}
          />
        </div>
      )}
    </li>
  );
}

function InUse() {
  return (
    <span className="inline-flex min-h-11 items-center gap-2 pr-1 font-semibold text-ok">
      <svg viewBox="0 0 20 20" className="size-5" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="9" fill="currentColor" />
        <path
          d="m5.75 10.25 3 3 5.5-6.25"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="stroke-ground"
        />
      </svg>
      In use
    </span>
  );
}
