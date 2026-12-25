import { ApolloLink, Observable, type FetchResult } from '@apollo/client';
import { nextAt } from '@/features/sync/outbox';
import { syncStore } from '@/features/sync/SyncStore';

/**
 * T6.3: parks card mutations (the ones carrying an opId) while offline, observable left open
 * so Apollo keeps the optimistic layer; the store forwards them on reconnect. Everything else
 * passes straight through — graphql-ws itself waits for the socket on queries/subscriptions.
 * Ops restored from the outbox always park, so they replay in order and get rebased.
 */
export const queueLink = new ApolloLink((operation, forward) => {
  const vars = operation.variables;
  const parks = syncStore.connection !== 'online' || operation.getContext()['restored'];
  if (!vars['opId'] || !parks) return forward(operation);
  return new Observable<FetchResult>(observer => {
    syncStore.park({
      at: nextAt(),
      op: operation.operationName,
      cardId: (vars['cardId'] ?? vars['id'] ?? null) as string | null,
      baseVersion: (vars['baseVersion'] ?? null) as number | null,
      operation,
      forward,
      observer,
    });
  });
});
