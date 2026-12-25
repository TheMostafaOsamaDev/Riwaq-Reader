import { useCallback, useEffect, useState } from "react";
import { getSource } from "../../sources/registry";
import { type Listing, loadListing, type Progress } from "./listing";

/** How long opening waits for the list. It is usually on the device and here
 *  in a few frames; opening without it would show the dialog at one height
 *  and then at another. */
const HOLD_MS = 250;

export interface ListingState {
  listing: Listing | null;
  /** "" when there are no words for it. */
  error: string | null;
  progress: Progress | null;
  retry: () => void;
}

/** The chapter listing of the novel the dialog is open for. `ready` once there
 *  is something to show: the list, a problem, or a wait worth showing. */
export function useListing(
  open: boolean,
  sourceId?: string,
  novelUrl?: string,
  entryId?: string,
): ListingState & { ready: boolean } {
  const [listing, setListing] = useState<Listing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [held, setHeld] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setHeld(false), HOLD_MS);
    return () => {
      clearTimeout(t);
      setHeld(true);
    };
  }, [open]);

  // `attempt` is in the list because it is what Try again changes.
  useEffect(() => {
    if (!open || !sourceId || !novelUrl) return;
    let cancelled = false;
    const source = getSource(sourceId);
    if (source)
      loadListing({
        source,
        sourceId,
        novelUrl,
        entryId,
        onProgress: setProgress,
        cancelled: () => cancelled,
      }).then(
        (l) => {
          if (!cancelled) setListing(l);
        },
        (e) => {
          if (!cancelled) setError(e instanceof Error ? e.message : String(e));
        },
      );
    else setError("");
    return () => {
      cancelled = true;
      setListing(null);
      setError(null);
      setProgress(null);
    };
  }, [open, sourceId, novelUrl, entryId, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  const ready = listing !== null || error !== null || !held;
  return { listing, error, progress, retry, ready };
}
