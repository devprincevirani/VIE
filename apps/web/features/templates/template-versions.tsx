import {
  type RecognitionProfile,
  type RecognitionProfileDetail,
  recognitionProfileSchema,
  type RollbackRequest,
} from "@vie/contracts";
import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ApiError, sendJson } from "../../lib/api";
import { Button } from "../../ui/button";
import { Card } from "../../ui/card";
import { Badge, Notice } from "../../ui/notice";
import { asExtract } from "./copy-template";
import { AnswerFields } from "./field-preview";

const dayAndTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

interface TemplateVersionsProps {
  template: RecognitionProfileDetail;
  /** The editor has text that an older version would replace. */
  hasUnsaved: boolean;
  onUsed: (template: RecognitionProfile) => void;
}

/** Every version stays, so a change that works worse is easy to take back. */
export function TemplateVersions({ template, hasUnsaved, onUsed }: TemplateVersionsProps) {
  const id = useId();
  const [changingTo, setChangingTo] = useState<number | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const messageBox = useRef<HTMLDivElement>(null);
  const hasOlder = template.versions.length > 1;

  const use = async (version: number) => {
    if (changingTo !== null) return;
    setChangingTo(version);
    setMessage(null);
    setFailure(null);
    try {
      const body: RollbackRequest = { version };
      const path = `/api/v1/recognition-profiles/${template.id}/rollback`;
      const changed = await sendJson(path, recognitionProfileSchema, { body });
      flushSync(() => {
        onUsed(changed);
        setMessage(`New photos use version ${version} again. Its text is in the boxes above.`);
      });
      // The button of this version is gone.
      messageBox.current?.focus();
    } catch (error) {
      const known = error instanceof ApiError ? error : null;
      setFailure(known?.errors[0]?.message ?? known?.message ?? "VIE did not answer.");
    }
    setChangingTo(null);
  };

  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-title font-bold">
        Versions
      </h2>
      <p className="max-w-[62ch] pt-1 pb-4 text-ink-soft">
        Every change to the question or the answer makes a new version. You can go back at any time.
      </p>
      <div ref={messageBox} role="status" tabIndex={-1} className="rounded-control">
        {message !== null && (
          <Notice tone="ok" className="mb-4">
            {message}
          </Notice>
        )}
      </div>
      <div role="alert">
        {failure !== null && (
          <Notice tone="bad" className="mb-4">
            {failure}
          </Notice>
        )}
      </div>
      {hasOlder && hasUnsaved && (
        <Notice tone="warn" id={`${id}-unsaved`} className="mb-4">
          The boxes above have changes that are not saved. Another version replaces them.
        </Notice>
      )}
      <Card className="px-5 py-1">
        <ol role="list" className="divide-y divide-line">
          {template.versions.map(({ number, created_at, is_active, task }) => {
            const { instructions, answer } = asExtract(task);
            return (
              <li key={number} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
                  <div>
                    <h3 className="flex flex-wrap items-center gap-2.5 font-semibold">
                      Version {number} {is_active && <Badge tone="signal">In use</Badge>}
                    </h3>
                    <p className="text-small text-ink-soft">
                      <time dateTime={created_at}>{dayAndTime.format(new Date(created_at))}</time>
                    </p>
                  </div>
                  {!is_active && (
                    <Button
                      blocked={changingTo !== null}
                      aria-describedby={hasUnsaved ? `${id}-unsaved` : undefined}
                      onClick={() => void use(number)}
                    >
                      {changingTo === number ? "Changing…" : "Use this version"}
                      <span className="sr-only">: {number}</span>
                    </Button>
                  )}
                </div>
                <details>
                  <summary className="min-h-11 cursor-pointer rounded-code py-2.5 text-small font-semibold">
                    Show version {number}
                  </summary>
                  <p className="max-w-[75ch] pb-4 whitespace-pre-line wrap-anywhere">
                    {instructions}
                  </p>
                  <div className="mb-2 rounded-control bg-ground p-4">
                    <AnswerFields shape={answer} />
                  </div>
                </details>
              </li>
            );
          })}
        </ol>
      </Card>
    </section>
  );
}
