import { useEffect, useEffectEvent } from "react";

const changes = new EventTarget();

/** Tells every block on the page that shows this address to load it again. */
export function announceChange(path: string): void {
  changes.dispatchEvent(new Event(path));
}

export function useChanges(path: string, onChange: () => void): void {
  const run = useEffectEvent(onChange);
  useEffect(() => {
    const listener = () => {
      run();
    };
    changes.addEventListener(path, listener);
    return () => {
      changes.removeEventListener(path, listener);
    };
  }, [path]);
}
