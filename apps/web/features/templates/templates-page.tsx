"use client";

import {
  type CreateRecognitionProfileRequest,
  type ReadyMadeProfile,
  type RecognitionProfile,
  recognitionProfileSchema,
  type TaskDefinition,
} from "@vie/contracts";
import Link from "next/link";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, sendJson } from "../../lib/api";
import { Button, ButtonLink, TEXT_LINK } from "../../ui/button";
import { Card } from "../../ui/card";
import { DeleteButton } from "../../ui/delete-button";
import { Badge, Notice } from "../../ui/notice";
import { Loading } from "../../ui/page";
import { useIsAdmin } from "../accounts/account";
import { describeTask } from "./describe-template";
import { useTemplates } from "./use-templates";

const GRID = "grid grid-cols-1 gap-4 md:grid-cols-2";

export function TemplatesPage() {
  const { answer, problem, askAgain } = useTemplates();
  const isAdmin = useIsAdmin();
  const [message, setMessage] = useState<React.ReactNode>(null);
  const messageBox = useRef<HTMLDivElement>(null);

  /** Says what happened, after the list knows it too. The pressed button is gone by then. */
  const show = async (text: React.ReactNode) => {
    await askAgain();
    flushSync(() => {
      setMessage(text);
    });
    messageBox.current?.focus();
  };

  const savedNames = new Set(answer?.items.map(({ name }) => name));

  return (
    <div>
      <div ref={messageBox} role="status" tabIndex={-1} className="rounded-control">
        {message !== null && (
          <Notice tone="ok" className="mb-5">
            {message}
          </Notice>
        )}
      </div>
      {answer === null && problem === null && <Loading />}
      <div role="alert">
        {problem !== null && (
          <div className="grid justify-items-start gap-4 pb-5">
            <Notice tone="bad">{problem}</Notice>
            <Button onClick={() => void askAgain()}>Try again</Button>
          </div>
        )}
      </div>

      {answer && (
        <div className="grid grid-cols-1 gap-8">
          <section aria-labelledby="your-templates">
            <h2 id="your-templates" className="pb-3 text-title font-bold">
              Your templates
            </h2>
            <ul role="list" className={GRID}>
              {answer.items.map((template) => (
                <li key={template.id}>
                  <SavedCard
                    template={template}
                    onDeleted={() => void show(`${template.name} was deleted.`)}
                  />
                </li>
              ))}
            </ul>
            {isAdmin && answer.items.every(({ is_built_in }) => is_built_in) && (
              <p className="pt-4 text-ink-soft">
                You have no template of your own yet. Add a ready-made one, or make a new one.
              </p>
            )}
          </section>

          {isAdmin && answer.ready_made.length > 0 && (
            <section aria-labelledby="ready-made">
              <h2 id="ready-made" className="text-title font-bold">
                Ready-made
              </h2>
              <p className="pt-1 pb-3 text-ink-soft">Add one, then change it as you like.</p>
              <ul role="list" className={GRID}>
                {answer.ready_made.map((template) => (
                  <li key={template.key}>
                    <ReadyMadeCard
                      template={template}
                      isAdded={savedNames.has(template.name)}
                      onAdded={({ id, name }) =>
                        void show(
                          <>
                            {name} is now under Your templates.{" "}
                            <Link href={`/templates/${id}`} className={TEXT_LINK}>
                              Change it
                            </Link>
                          </>,
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function SavedCard({
  template,
  onDeleted,
}: {
  template: RecognitionProfile;
  onDeleted: () => void;
}) {
  const { id, name, is_built_in } = template;
  const isAdmin = useIsAdmin();
  const label = <span className="sr-only">: {name}</span>;
  return (
    <TemplateCard template={template} badge={is_built_in && <Badge>From VIE</Badge>}>
      <ButtonLink href={`/?template=${id}`} icon="photo">
        Use on a photo{label}
      </ButtonLink>
      {isAdmin && is_built_in && (
        <ButtonLink href={`/templates/new?copy=${id}`} tone="quiet">
          Make a copy{label}
        </ButtonLink>
      )}
      {isAdmin && !is_built_in && (
        <>
          <ButtonLink href={`/templates/${id}`} tone="quiet">
            Change{label}
          </ButtonLink>
          <DeleteButton
            thing="template"
            name={name}
            path={`/api/v1/recognition-profiles/${id}`}
            tone="quiet"
            onDeleted={onDeleted}
          >
            VIE removes {name} from your templates. You cannot undo this. Results that you already
            have stay.
          </DeleteButton>
        </>
      )}
    </TemplateCard>
  );
}

function ReadyMadeCard({
  template,
  isAdded,
  onAdded,
}: {
  template: ReadyMadeProfile;
  isAdded: boolean;
  onAdded: (template: RecognitionProfile) => void;
}) {
  const [isAdding, setIsAdding] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const { name, description, task } = template;

  const add = async () => {
    if (isAdding) return;
    setIsAdding(true);
    setFailure(null);
    try {
      const body: CreateRecognitionProfileRequest = { name, description, task };
      onAdded(await sendJson("/api/v1/recognition-profiles", recognitionProfileSchema, { body }));
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      setFailure(known?.errors[0]?.message ?? known?.message ?? "VIE did not answer.");
    }
    setIsAdding(false);
  };

  return (
    <TemplateCard template={template} badge={isAdded && <Badge tone="ok">Added</Badge>}>
      {!isAdded && (
        <Button icon="plus" blocked={isAdding} onClick={() => void add()}>
          {isAdding ? "Adding…" : "Add"}
          <span className="sr-only">: {name}</span>
        </Button>
      )}
      <div role="alert" className="w-full empty:hidden">
        {failure !== null && <p className="text-bad wrap-anywhere">{failure}</p>}
      </div>
    </TemplateCard>
  );
}

function TemplateCard({
  template: { name, description, task },
  badge,
  children,
}: {
  template: { name: string; description: string; task: TaskDefinition };
  badge: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card className="flex h-full flex-col justify-between gap-4 p-5">
      <div className="wrap-anywhere">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <h3 className="text-title font-bold">{name}</h3>
          {badge}
        </div>
        {description !== "" && <p className="pt-1">{description}</p>}
        <p className="pt-2 text-small text-ink-soft">{describeTask(task)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">{children}</div>
    </Card>
  );
}
