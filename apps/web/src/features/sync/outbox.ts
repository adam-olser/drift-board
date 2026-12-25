/**
 * The offline queue's copy on disk, so closing the tab does not lose edits. One localStorage key
 * per opId: tabs never overwrite each other's entries, and a double send is caught by the ledger.
 */
const PREFIX = 'driftboard.outbox.';

export interface SavedOp {
  /** Queue order across entries; strictly increasing. */
  at: number;
  op: string;
  variables: Record<string, unknown>;
  /** The optimistic result, so the edit is on screen again before it is sent. */
  optimistic: unknown;
}

let last = 0;
export const nextAt = () => (last = Math.max(Date.now(), last + 1));

const keyOf = (variables: Record<string, unknown>) => PREFIX + String(variables['opId']);

export function saveOp(saved: SavedOp): void {
  try {
    localStorage.setItem(keyOf(saved.variables), JSON.stringify(saved));
  } catch {
    // private mode or a full disk: the queue still works, it just does not outlive the tab
  }
}

export function forgetOp(variables: Record<string, unknown>): void {
  try {
    localStorage.removeItem(keyOf(variables));
  } catch {
    // nothing was saved either
  }
}

export function loadOutbox(): SavedOp[] {
  try {
    return Object.keys(localStorage)
      .filter(key => key.startsWith(PREFIX))
      .flatMap(key => {
        try {
          return [JSON.parse(localStorage.getItem(key) ?? '') as SavedOp];
        } catch {
          localStorage.removeItem(key); // unreadable; dropping it beats failing on every load
          return [];
        }
      })
      .sort((a, b) => a.at - b.at);
  } catch {
    return [];
  }
}
