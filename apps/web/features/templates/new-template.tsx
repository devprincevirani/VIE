"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "../../ui/button";
import { Notice } from "../../ui/notice";
import { Loading } from "../../ui/page";
import { copyOf, NEW_TEMPLATE, type TemplateText } from "./copy-template";
import { TemplateEditor } from "./template-editor";
import { useTemplates } from "./use-templates";

/** An empty template, or with `?copy=<id>` in the address one that starts like another. */
export function NewTemplate() {
  const copiedId = useSearchParams().get("copy");
  return copiedId === null ? (
    <NewEditor start={NEW_TEMPLATE} />
  ) : (
    <CopiedTemplate key={copiedId} id={copiedId} />
  );
}

function CopiedTemplate({ id }: { id: string }) {
  const { answer, problem, askAgain } = useTemplates();
  if (answer === null) {
    if (problem === null) return <Loading />;
    return (
      <div role="alert" className="grid justify-items-start gap-4">
        <Notice tone="bad">{problem}</Notice>
        <Button onClick={() => void askAgain()}>Try again</Button>
      </div>
    );
  }
  const template = answer.items.find((item) => item.id === id);
  const names = answer.items.map(({ name }) => name);
  // The editor keeps its place and its text, also when the list loads again.
  return (
    <div className="grid grid-cols-1 gap-4">
      {!template && (
        <Notice tone="warn">
          The template to copy does not exist anymore. You can start with a new one.
        </Notice>
      )}
      <NewEditor key="editor" start={template ? copyOf(template, names) : NEW_TEMPLATE} />
    </div>
  );
}

function NewEditor({ start }: { start: TemplateText }) {
  const router = useRouter();
  return (
    <TemplateEditor
      id={null}
      start={start}
      onSaved={() => {
        router.push("/templates");
      }}
    />
  );
}
