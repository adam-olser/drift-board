import type { ApolloClient, NextLink, Observer, Operation } from '@apollo/client';
import { makeAutoObservable, observableShallow, runInAction } from 'mobx';
import { restoreOutbox } from '@/apollo/cardOps';
import type { PresenceFieldsFragment } from '@/gql/graphql';
import { forgetOp, saveOp } from './outbox';
import { rebase, type Replayable } from './replay';

/** `connecting` is the first attempt only: a sleeping host is not the same as being offline. */
export type Connection = 'connecting' | 'online' | 'offline' | 'syncing';

export interface LogEntry {
  ts: number;
  op: string;
  vars: Record<string, unknown>;
  status: 'ok' | 'error' | 'pending';
  ms: number;
  /** Card the op touched, when it is a card mutation. */
  cardId: string | null;
  /** Card key from the result, once it landed. */
  key?: string;
  /** Error code from the server, when rejected. */
  error?: string;
}

/** An operation parked while offline; forwarded by replay() (T6.3). */
export interface PendingOp extends Replayable {
  /** Queue order in the outbox. */
  at: number;
  operation: Operation;
  forward: NextLink;
  observer: Observer<unknown>;
}

export type ToastKind = 'ok' | 'queued' | 'error';
export interface Toast {
  id: number;
  message: string;
  kind: ToastKind;
  action?: ToastAction | undefined;
}
export interface ToastAction {
  label: string;
  run: () => void;
}

/** Good news leaves by itself, long enough to reach Undo; a dropped edit waits to be read. */
const OK_TOAST_MS = 8000;
const MAX_TOASTS = 4;

const persist = (entry: PendingOp) =>
  saveOp({
    at: entry.at,
    op: entry.op,
    variables: { ...entry.operation.variables, baseVersion: entry.baseVersion ?? undefined },
    // why: Apollo puts the mutation's optimisticResponse in the link context.
    optimistic: entry.operation.getContext()['optimisticResponse'],
  });

/**
 * MobX owns the sync engine only (PLAN.md): connection state, log, offline queue, toasts, peers.
 * Domain data stays in Apollo's cache.
 */
export class SyncStore {
  connection: Connection = 'connecting';
  log: LogEntry[] = [];
  queue: PendingOp[] = [];
  toasts: Toast[] = [];
  peers: PresenceFieldsFragment[] = [];
  /** My session id, so card-level presence can leave me out. */
  me: string | null = null;
  replayProgress: { done: number; total: number } | null = null;
  /** graphql-ws ping → pong round trip, for the header pill. */
  latencyMs: number | null = null;
  /** When the socket was last lost, or when the page started connecting. */
  offlineSince: number | null = Date.now();
  /** The board whose subscription is live on this connection; null after a drop or on leaving. */
  joined: string | null = null;
  private replaying = false;
  private pingSentAt = 0;
  private client: ApolloClient<unknown> | null = null;
  private nextToast = 1;

  constructor() {
    // why: queue entries hold Apollo Operation/Observer objects that must not be proxied.
    // (MobX 7 renamed observable.shallow to observableShallow.)
    makeAutoObservable<this, 'client'>(this, { queue: observableShallow, client: false });
  }

  /** Hands over the client for the post-replay refetch, and queues what the last page left. */
  attach(client: ApolloClient<unknown>) {
    if (this.client === client) return; // StrictMode runs the effect twice
    this.client = client;
    restoreOutbox(client);
    if (this.connection === 'online') void this.replay();
  }

  setConnection(state: Connection) {
    if (state === 'offline') {
      this.offlineSince ??= Date.now();
      this.joined = null;
    } else this.offlineSince = null;
    this.connection = state;
  }

  pingSent() {
    this.pingSentAt = Date.now();
  }

  pongReceived() {
    this.latencyMs = Date.now() - this.pingSentAt;
  }

  setPeers(peers: PresenceFieldsFragment[], me: string | null) {
    this.peers = peers;
    this.me = me;
  }

  /** The subscription delivered its first event since (re)connecting. */
  joinedBoard(boardId: string) {
    this.joined = boardId;
  }

  leftBoard() {
    this.joined = null;
    this.peers = [];
  }

  /** Peers other than me looking at this card (T9.1). */
  viewersOf(cardId: string): PresenceFieldsFragment[] {
    return this.peers.filter(p => p.viewingCardId === cardId && p.sessionId !== this.me);
  }

  addLog(entry: LogEntry): LogEntry {
    this.log.push(entry);
    if (this.log.length > 200) this.log.shift(); // ponytail: ring buffer by shift, fine at 200
    return this.log[this.log.length - 1] as LogEntry;
  }

  settleLog(entry: LogEntry, patch: Partial<LogEntry>) {
    Object.assign(entry, patch);
  }

  /** History rows for the card panel, newest first. */
  logFor(cardId: string): LogEntry[] {
    return this.log.filter(e => e.cardId === cardId).reverse();
  }

  toast(message: string, kind: ToastKind = 'error', action?: ToastAction) {
    const id = this.nextToast++;
    this.toasts = [...this.toasts.slice(1 - MAX_TOASTS), { id, message, kind, action }];
    if (kind === 'ok') setTimeout(() => this.dismissToast(id), OK_TOAST_MS);
  }

  dismissToast(id: number) {
    this.toasts = this.toasts.filter(t => t.id !== id);
  }

  park(entry: PendingOp) {
    this.queue.push(entry);
    persist(entry);
  }

  /** Cards with a parked op, for the dashed row style (T6.4). */
  isQueued(cardId: string): boolean {
    return this.queue.some(e => e.cardId === cardId);
  }

  /**
   * On every (re)connect: forward the parked ops one at a time, rebasing baseVersion from each
   * result, then refetch. A rejected op has already errored its observer (layer dropped, toast
   * shown). Exactly one loop runs: if the socket drops mid-way, graphql-ws resends the op in flight
   * itself, so the loop just waits and the next `connected` only updates the state.
   */
  async replay() {
    if (this.replaying || this.queue.length === 0) {
      this.setConnection(this.replaying ? 'syncing' : 'online');
      return;
    }
    this.replaying = true;
    this.replayProgress = { done: 0, total: this.queue.length };
    this.setConnection('syncing');
    // The outer loop is for edits made during the refetch: still "syncing", so they parked.
    do {
      while (this.queue.length > 0) await this.sendHead();
      // allSettled: a failed refetch must not leave the store syncing forever.
      await Promise.allSettled([this.client?.refetchQueries({ include: 'active' })]);
    } while (this.queue.length > 0);
    runInAction(() => {
      const sent = this.replayProgress?.done ?? 0;
      this.replaying = false;
      this.replayProgress = null;
      if (this.connection !== 'syncing') return; // dropped again; the next connect takes over
      this.connection = 'online';
      this.toast(`Back online — ${sent} queued ${sent === 1 ? 'change' : 'changes'} synced`, 'ok');
    });
  }

  private async sendHead() {
    const entry = this.queue[0] as PendingOp;
    if (entry.baseVersion != null) entry.operation.variables['baseVersion'] = entry.baseVersion;
    const result = await new Promise<Record<string, unknown> | null>(resolve => {
      let data: Record<string, unknown> | null = null;
      entry.forward(entry.operation).subscribe({
        next: r => {
          data = (r.data as Record<string, unknown> | null) ?? null;
          entry.observer.next?.(r);
        },
        error: e => {
          entry.observer.error?.(e);
          resolve(null);
        },
        complete: () => {
          entry.observer.complete?.();
          resolve(data);
        },
      });
    });
    runInAction(() => {
      this.queue = this.queue.filter(e => e !== entry);
      forgetOp(entry.operation.variables);
      const updated = result?.['updateCard'] as { id: string; version: number } | undefined;
      if (updated) {
        this.queue = rebase(this.queue, { cardId: updated.id, version: updated.version });
        this.queue.forEach(persist); // the new baseVersions must survive a reload too
      }
      if (this.replayProgress) {
        this.replayProgress.done += 1;
        this.replayProgress.total = this.replayProgress.done + this.queue.length;
      }
    });
  }
}

export const syncStore = new SyncStore();
// Exposed for the interview demo and the browser verify scripts (D-018); not used by app code.
Object.assign(window, { syncStore });
