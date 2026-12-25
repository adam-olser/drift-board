/** The replay loop against a hand-driven transport: order, single flight, and nothing left behind. */
import type { Operation } from '@apollo/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const disk = new Map<string, string>();
vi.stubGlobal('window', globalThis);
vi.stubGlobal(
  'localStorage',
  new Proxy(
    {
      getItem: (k: string) => disk.get(k) ?? null,
      setItem: (k: string, v: string) => void disk.set(k, v),
      removeItem: (k: string) => void disk.delete(k),
    },
    {
      ownKeys: () => [...disk.keys()],
      getOwnPropertyDescriptor: () => ({ configurable: true, enumerable: true }),
    }
  )
);
const { SyncStore } = await import('./SyncStore');
const { loadOutbox, nextAt } = await import('./outbox');

const tick = () => new Promise(r => setTimeout(r));

function setup() {
  const store = new SyncStore();
  const sent: { id: string; baseVersion: unknown; answer: (data?: object) => Promise<void> }[] = [];
  let refetched = () => {};
  const refetchQueries = vi.fn(() => new Promise<void>(resolve => (refetched = resolve)));
  store.attach({ refetchQueries } as never);
  const settled: string[] = [];
  const park = (id: string, baseVersion: number | null = null) => {
    const variables: Record<string, unknown> = { opId: id };
    const operation = { variables, getContext: () => ({}) } as unknown as Operation;
    store.park({
      at: nextAt(),
      op: baseVersion === null ? 'MoveCard' : 'UpdateCard',
      cardId: 'card',
      baseVersion,
      operation,
      forward: () =>
        ({
          subscribe: (o: { next: (r: object) => void; complete: () => void }) => {
            sent.push({
              id,
              baseVersion: variables['baseVersion'],
              answer: async (data = {}) => {
                o.next({ data });
                o.complete();
                await tick();
              },
            });
          },
        }) as never,
      observer: { complete: () => void settled.push(id) },
    });
  };
  return { store, sent, settled, park, refetch: async () => (refetched(), await tick()) };
}

describe('SyncStore.replay', () => {
  beforeEach(() => disk.clear());

  it('sends one op at a time, in order, and rebases later edits on the same card', async () => {
    const { store, sent, park, refetch } = setup();
    store.setConnection('offline');
    park('first', 1);
    park('second', 1);
    void store.replay();
    expect(sent.map(s => s.id)).toEqual(['first']);
    await sent[0]!.answer({ updateCard: { id: 'card', version: 2 } });
    expect(sent.map(s => s.id)).toEqual(['first', 'second']);
    expect(sent[1]!.baseVersion).toBe(2);
    expect(loadOutbox().map(s => s.variables['baseVersion'])).toEqual([2]);
    await sent[1]!.answer();
    await refetch();
    expect(store.connection).toBe('online');
    expect(loadOutbox()).toEqual([]);
  });

  it('a drop and reconnect mid-replay does not start a second loop', async () => {
    const { store, sent, settled, park, refetch } = setup();
    store.setConnection('offline');
    ['a', 'b', 'c'].forEach(id => park(id));
    void store.replay();
    store.setConnection('offline');
    void store.replay(); // the socket's next `connected`; graphql-ws resends `a` by itself
    for (let i = 0; i < 3; i++) await sent[i]!.answer();
    await refetch();
    expect(sent.map(s => s.id)).toEqual(['a', 'b', 'c']);
    expect(settled).toEqual(['a', 'b', 'c']);
    expect(store.connection).toBe('online');
  });

  it('sends an edit parked while the final refetch is running', async () => {
    const { store, sent, park, refetch } = setup();
    store.setConnection('offline');
    park('a');
    void store.replay();
    await sent[0]!.answer();
    expect(store.connection).toBe('syncing');
    park('late');
    await refetch();
    expect(sent.map(s => s.id)).toEqual(['a', 'late']);
    await sent[1]!.answer();
    await refetch();
    expect(store.queue).toHaveLength(0);
    expect(store.connection).toBe('online');
  });

  it('stays offline when the socket drops during the refetch, and resumes on the next connect', async () => {
    const { store, sent, park, refetch } = setup();
    store.setConnection('offline');
    park('a');
    void store.replay();
    await sent[0]!.answer();
    store.setConnection('offline');
    await refetch();
    expect(store.connection).toBe('offline');
    void store.replay();
    expect(store.connection).toBe('online');
  });
});
