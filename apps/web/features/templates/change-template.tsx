"use client";

import { type RecognitionProfileDetail, recognitionProfileDetailSchema } from "@vie/contracts";
import { useEffect, useState } from "react";
import { ApiError, getJson } from "../../lib/api";
import { Button, ButtonLink } from "../../ui/button";
import { Notice } from "../../ui/notice";
import { EmptyState, Loading, PageTitle } from "../../ui/page";
import { textOf } from "./copy-template";
import { TemplateEditor } from "./template-editor";
import { TemplateVersions } from "./template-versions";

interface Saved {
  /** null before the first answer. */
  template: RecognitionProfileDetail | null;
  /** Why the last question got no answer. */
  problem: string | null;
  notFound: boolean;
}

/** The page of one saved template, with its older versions. */
export function ChangeTemplate({ id }: { id: string }) {
  const [saved, setSaved] = useState<Saved>({ template: null, problem: null, notFound: false });
  const [hasUnsaved, setHasUnsaved] = useState(false);
  // Another version puts other text in the editor, so the editor starts again.
  const [restarts, setRestarts] = useState(0);
  const { template, problem, notFound } = saved;

  /** An earlier answer stays, so a person never loses the text in the editor. */
  const show = (next: Saved) => {
    setSaved((before) => ({ ...next, template: next.template ?? before.template }));
  };
  const askAgain = () => void askForTemplate(id).then(show);

  useEffect(() => {
    const stop = new AbortController();
    void askForTemplate(id, stop.signal).then((next) => {
      if (!stop.signal.aborted) setSaved(next);
    });
    return () => {
      stop.abort();
    };
  }, [id]);

  if (notFound) {
    return (
      <>
        <PageTitle title="Change template" />
        <EmptyState text="This template does not exist. Someone may have deleted it.">
          <ButtonLink href="/templates">All templates</ButtonLink>
        </EmptyState>
      </>
    );
  }

  return (
    <div>
      <PageTitle
        title="Change template"
        intro="Results that you already have stay as they are. New photos use what you save here."
      />
      <div role="alert">
        {problem !== null && (
          <div className="grid justify-items-start gap-4 pb-5">
            <Notice tone="bad">{problem}</Notice>
            <Button onClick={askAgain}>Try again</Button>
          </div>
        )}
      </div>
      {template === null && problem === null && <Loading lines={5} />}
      {template?.is_built_in && (
        <EmptyState text={`${template.name} comes with VIE, so it always stays the same.`}>
          <ButtonLink tone="solid" icon="copy" href={`/templates/new?copy=${template.id}`}>
            Make a copy
          </ButtonLink>
        </EmptyState>
      )}
      {template && !template.is_built_in && (
        <div className="grid grid-cols-1 gap-8">
          <TemplateEditor
            key={restarts}
            id={template.id}
            start={textOf(template)}
            onUnsaved={setHasUnsaved}
            onSaved={askAgain}
          />
          <TemplateVersions
            template={template}
            hasUnsaved={hasUnsaved}
            onUsed={(changed) => {
              const versions = template.versions.map((version) => ({
                ...version,
                is_active: version.number === changed.version,
              }));
              setSaved((before) => ({ ...before, template: { ...changed, versions } }));
              setRestarts((count) => count + 1);
            }}
          />
        </div>
      )}
    </div>
  );
}

async function askForTemplate(id: string, signal?: AbortSignal): Promise<Saved> {
  try {
    const path = `/api/v1/recognition-profiles/${encodeURIComponent(id)}`;
    const template = await getJson(path, recognitionProfileDetailSchema, signal);
    return { template, problem: null, notFound: false };
  } catch (error) {
    const known = error instanceof ApiError ? error : null;
    return {
      template: null,
      problem: known?.message ?? "VIE did not answer.",
      // An address that is not an ID gets "invalid_request".
      notFound: known?.code === "not_found" || known?.code === "invalid_request",
    };
  }
}
