import { type User, usersResponseSchema } from "@vie/contracts";
import { useCallback, useEffect, useState } from "react";
import { ApiError, getJson } from "../../lib/api";

export const PEOPLE = "/api/v1/users";

/** Everyone who has an account. */
export function usePeople() {
  /** null before the first answer. */
  const [people, setPeople] = useState<User[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const { items } = await getJson(PEOPLE, usersResponseSchema, signal);
      setPeople(items);
      setProblem(null);
    } catch (error) {
      if (signal?.aborted) return;
      setProblem(error instanceof ApiError ? error.message : "VIE did not answer.");
    }
  }, []);
  useEffect(() => {
    const stop = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- It is set after the answer arrives.
    void load(stop.signal);
    return () => {
      stop.abort();
    };
  }, [load]);

  /** Shows a new or changed person at once, in the order of the names. */
  const keep = (person: User) => {
    setPeople((before) =>
      [...(before ?? []).filter(({ id }) => id !== person.id), person].toSorted((a, b) =>
        a.name.localeCompare(b.name),
      ),
    );
  };
  return { people, problem, load, keep };
}
