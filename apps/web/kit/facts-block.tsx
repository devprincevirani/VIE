"use client";

import { useEffect, useEffectEvent, useState } from "react";
import { ApiError, getJson, type Schema } from "../lib/api";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Facts, Loading } from "../ui/page";
import { useChanges } from "./changes";

export interface FactsOptions<T> {
  title?: string;
  from: string;
  schema: Schema<T>;
  /** Picks the values, each with its name. */
  show: (answer: T) => (readonly [name: string, value: string | number])[];
  /** For a few important numbers. */
  big?: boolean;
}

export function FactsBlock<T>({ title, from, schema, show, big = false }: FactsOptions<T>) {
  const [answer, setAnswer] = useState<{ value: T } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = async (signal?: AbortSignal) => {
    try {
      const value = await getJson(from, schema, signal);
      setAnswer({ value });
      setProblem(null);
    } catch (error) {
      if (signal?.aborted) return;
      setProblem(error instanceof ApiError ? error.message : "VIE did not answer.");
    }
  };
  const loadFirst = useEffectEvent((signal: AbortSignal) => load(signal));
  useEffect(() => {
    const stop = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- It is set after the answer arrives.
    void loadFirst(stop.signal);
    return () => {
      stop.abort();
    };
  }, [from]);
  useChanges(from, () => void load());

  return (
    <section>
      {title !== undefined && <h2 className="pb-3 text-title font-bold">{title}</h2>}
      {answer && (
        <Card>
          <Facts facts={show(answer.value)} big={big} />
        </Card>
      )}
      {!answer && problem === null && <Loading lines={2} />}
      {problem !== null && (
        <>
          <p role="alert" className="py-3 text-bad">
            {problem}
          </p>
          <Button onClick={() => void load()}>Try again</Button>
        </>
      )}
    </section>
  );
}
