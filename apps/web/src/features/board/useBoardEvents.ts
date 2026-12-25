import { useApolloClient, useQuery, useSubscription } from '@apollo/client';
import { useEffect } from 'react';
import { appendCard, removeCard } from '@/apollo/cardList';
import { syncStore } from '@/features/sync/SyncStore';
import {
  BoardDocument,
  BoardEventsDocument,
  SetViewingDocument,
  ViewerDocument,
} from '@/gql/graphql';

/**
 * T4.5: one boardEvents subscription per board screen, plus telling the board which card I have
 * open. CardUpdated/CardMoved need no handler: Apollo writes the subscription result to the cache
 * and normalises the Card objects by id. Must be called from an observer (reads the store).
 */
export function useBoardEvents(boardId: string | undefined, viewingCardId: string | null) {
  const client = useApolloClient();
  const { data } = useQuery(ViewerDocument);
  const sessionId = data?.viewer.session?.id;
  useSubscription(BoardEventsDocument, {
    variables: { boardId: boardId ?? '' },
    skip: !boardId || !sessionId,
    onData: ({ data: { data: result } }) => {
      const event = result?.boardEvents;
      if (!event || !boardId) return;
      // why: the first event after every (re)connect is our own join. Whatever was published
      // before it was missed — on load, and after any drop, queued edits or not — so refetch once.
      if (syncStore.joined !== boardId) {
        syncStore.joinedBoard(boardId);
        void client.refetchQueries({ include: [BoardDocument] });
      }
      // My own events are applied too: they may come from my other tab, and both are idempotent.
      if (event.__typename === 'PresenceChanged')
        syncStore.setPeers(event.peers, sessionId ?? null);
      if (event.__typename === 'CardCreated') appendCard(client.cache, boardId, event.card);
      if (event.__typename === 'CardDeleted') removeCard(client.cache, event.cardId);
    },
  });
  useEffect(() => () => syncStore.leftBoard(), [boardId]);

  // Card-level presence lives on the server's side of this connection, so say it again on rejoin.
  const joined = boardId !== undefined && syncStore.joined === boardId;
  useEffect(() => {
    if (!joined || !viewingCardId) return;
    const tell = (cardId: string | null) =>
      void client
        .mutate({ mutation: SetViewingDocument, variables: { boardId, cardId } })
        .catch(() => undefined); // presence is best effort: never queued, never a toast
    tell(viewingCardId);
    return () => tell(null);
  }, [client, boardId, joined, viewingCardId]);
}
