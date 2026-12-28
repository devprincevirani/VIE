"use client";

import { type AiModel, aiModelSchema, type AiPlatform } from "@vie/contracts";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, sendJson } from "../../lib/api";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { DeleteButton } from "../../ui/delete-button";
import { Badge, Notice } from "../../ui/notice";
import { EmptyState, Loading, PageTitle } from "../../ui/page";
import { AiForm } from "./ai-form";
import {
  describeAiProblem,
  describeLoading,
  fullName,
  isBuiltIn,
  whereThePhotoGoes,
} from "./describe-ai";
import { PhotoPath } from "./photo-path";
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

  /** Shows the new list and says what happened. The keyboard goes on at the card that changed. */
  const show = (text: string, update: (items: AiModel[]) => AiModel[], changed: AiModel | null) => {
    flushSync(() => {
      change(update);
      setNotice(text);
    });
    const target = changed ? document.getElementById(titleId(changed)) : noticeBox.current;
    target?.focus();
    void askAgain();
  };

  const added = (ai: AiModel) => {
    setIsAdding(false);
    setNewest(ai.id);
    show(
      `${fullName(ai)} is saved. ${ai.is_active ? "VIE uses it for new photos." : 'Press "Use this" to use it for new photos.'}`,
      (items) => [...items.filter(({ id }) => id !== ai.id), ai],
      ai,
    );
  };

  // After adding one, the next step is "Use this" in the list.
  const newestWaits = answer?.items.some(({ id, is_active }) => id === newest && !is_active);
  const isEmpty = answer?.items.length === 0;
  const add = answer && !isAdding && (
    <Button
      ref={addButton}
      tone={newestWaits ? "outline" : "solid"}
      icon="plus"
      onClick={() => {
        setNotice(null);
        setIsAdding(true);
      }}
    >
      Add AI
    </Button>
  );

  return (
    <div>
      <PageTitle
        title="AI models"
        intro="Choose which AI looks at your new photos, and see where they go."
      >
        {!isEmpty && add}
      </PageTitle>

      <div ref={noticeBox} role="status" tabIndex={-1} className="rounded-control">
        {notice !== null && (
          <Notice tone="ok" className="mb-5">
            {notice}
          </Notice>
        )}
      </div>
      {answer === null && problem === null && <Loading />}
      {problem !== null && (
        <p role="alert" className="pb-5 text-bad">
          {problem} Trying again.
        </p>
      )}

      {answer && isAdding && (
        <section aria-labelledby="add-ai" className="pb-4">
          <Card className="p-5 sm:p-7">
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
          </Card>
        </section>
      )}

      {isEmpty && !isAdding && (
        <EmptyState text="VIE has no AI yet. Add the first one, and VIE uses it for new photos.">
          {add}
        </EmptyState>
      )}
      {answer && !isEmpty && (
        // While a form is open, the card next to it keeps its own height.
        <ul role="list" className="grid grid-cols-1 gap-4 has-[form]:items-start md:grid-cols-2">
          {inUseFirst(answer.items).map((ai) => (
            <li key={ai.id} className={ai.is_active ? "md:col-span-2" : ""}>
              <AiCard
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
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const inUseFirst = (items: AiModel[]): AiModel[] =>
  items.toSorted((a, b) => Number(b.is_active) - Number(a.is_active));

const titleId = ({ id }: AiModel) => `ai-${id}`;

interface AiCardProps {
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

function AiCard({ ai, platforms, isNewest, onUsed, onChanged, onDeleted, onRefused }: AiCardProps) {
  const [isChanging, setIsChanging] = useState(false);
  const [isSwitching, setIsSwitching] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const problem = describeAiProblem(ai);
  const loading = ai.is_active ? describeLoading(ai) : null;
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
    <Card
      className={`flex h-full flex-col ${ai.is_active ? "border-2 border-signal p-5 sm:p-7" : "p-5"}`}
    >
      <div
        className={
          ai.is_active
            ? "grid grid-cols-1 gap-x-8 gap-y-4 md:grid-cols-[1fr_1.1fr] md:items-center"
            : "flex flex-1 flex-col justify-between gap-y-4"
        }
      >
        <div className="min-w-0 wrap-anywhere">
          {ai.is_active && <Badge tone="signal">In use</Badge>}
          <h2 id={titleId(ai)} tabIndex={-1} className="rounded-code">
            <span className={`font-bold ${ai.is_active ? "text-page" : "text-title"}`}>
              {ai.platform_name}
            </span>{" "}
            <span className="block">{ai.model_name}</span>
          </h2>
          {ai.note !== null && <p>{ai.note}</p>}
          <p className="text-ink-soft">{whereThePhotoGoes(ai.ai, ai.platform_name)}</p>
          {isBuiltIn(ai) ? (
            <p className="text-ink-soft">It comes with VIE and always stays.</p>
          ) : (
            ai.is_active && <p className="text-ink-soft">To delete it, use another AI first.</p>
          )}
        </div>
        <PhotoPath ai={ai} />
      </div>
      <div role="status">
        {problem && (
          <Notice tone="warn" className="mt-4">
            <strong className="font-semibold">{problem.title}</strong>{" "}
            {ai.unavailable_reason === "no_key" ? 'Press "Change" to add one.' : problem.advice}
          </Notice>
        )}
        {loading !== null && <p className="pt-4 text-ink-soft">{loading}</p>}
      </div>
      {(canChange || !ai.is_active) && (
        <div className="flex flex-wrap items-center gap-2 pt-4">
          {!ai.is_active && (
            <Button
              tone={isNewest ? "solid" : "outline"}
              blocked={isSwitching}
              onClick={() => void use()}
            >
              {isSwitching ? "Changing…" : "Use this"}
              {label}
            </Button>
          )}
          {canChange && (
            <Button
              ref={changeButton}
              tone="quiet"
              // Alone in its row, its words start where the other words start.
              className={ai.is_active ? "-ml-4" : ""}
              aria-expanded={isChanging}
              onClick={() => {
                setIsChanging(!isChanging);
              }}
            >
              Change{label}
            </Button>
          )}
          {canChange && !ai.is_active && (
            <DeleteButton
              thing="AI"
              name={fullName(ai)}
              path={`/api/v1/ai-models/${ai.id}`}
              tone="quiet"
              onDeleted={onDeleted}
            >
              VIE deletes {fullName(ai)}
              {ai.has_key && " and its key"}. You cannot undo this. Photos that still wait for this
              AI will fail. Its results stay.
            </DeleteButton>
          )}
        </div>
      )}
      <div role="alert">{failure !== null && <p className="pt-3 text-bad">{failure}</p>}</div>
      {isChanging && (
        <div className="mt-5 border-t border-line pt-5">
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
    </Card>
  );
}
