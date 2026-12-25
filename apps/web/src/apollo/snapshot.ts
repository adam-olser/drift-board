import type { ApolloCache, NormalizedCacheObject } from '@apollo/client';

/** Bump when a schema change makes old snapshots misleading; a missing field just refetches. */
const KEY = 'driftboard.snapshot.1';

/** Show the last-seen boards at once; the join refetch (D-020) then brings them up to date. */
export function restoreSnapshot(cache: ApolloCache<unknown>): void {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved) cache.restore(JSON.parse(saved) as NormalizedCacheObject);
  } catch {
    // no storage, or an unreadable snapshot the next save replaces: start from the network
  }
}

/** Save when the page is hidden or closed. Optimistic layers are left out: the outbox has those. */
export function keepSnapshot(cache: ApolloCache<unknown>): () => void {
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(cache.extract()));
    } catch {
      // private mode or over quota: the next load starts from the network, as before
    }
  };
  const onVisibility = () => document.visibilityState === 'hidden' && save();
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', onVisibility);
  return () => {
    window.removeEventListener('pagehide', save);
    document.removeEventListener('visibilitychange', onVisibility);
  };
}
