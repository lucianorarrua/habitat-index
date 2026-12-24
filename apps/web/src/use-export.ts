import { useCallback, useEffect, useState } from "react";

export type Load<T> = { status: "loading" } | { status: "failed" } | { status: "ready"; data: T };

/** Reads one of an urban area's exported files, on its own: another that fails does not affect it. The function reads it again. */
export function useExport<T>(read: (urbanArea: string) => Promise<T>, urbanArea: string): [Load<T>, () => void] {
  const [load, setLoad] = useState<Load<T>>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoad({ status: "loading" });
    read(urbanArea)
      .then((data) => !cancelled && setLoad({ status: "ready", data }))
      .catch((error: unknown) => {
        // The detail is for the console; the visitor only gets the generic message.
        console.error(error);
        if (!cancelled) setLoad({ status: "failed" });
      });
    return () => {
      cancelled = true;
    };
  }, [read, urbanArea, attempt]);

  return [load, useCallback(() => setAttempt((previous) => previous + 1), [])];
}
