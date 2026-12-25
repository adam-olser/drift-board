import type { ApolloCache, Reference } from '@apollo/client';
import { CardFieldsFragmentDoc, type CardFieldsFragment } from '@/gql/graphql';

const boardRef = (cache: ApolloCache<unknown>, boardId: string) =>
  cache.identify({ __typename: 'Board', id: boardId });

/** The only code that adds to or removes from Board.cards. Everything else normalises by id. */
export function appendCard(cache: ApolloCache<unknown>, boardId: string, card: CardFieldsFragment) {
  const id = boardRef(cache, boardId);
  const ref = cache.writeFragment({
    fragment: CardFieldsFragmentDoc,
    fragmentName: 'CardFields',
    data: card,
  });
  if (!id || !ref) return;
  cache.modify({
    id,
    fields: {
      cards: existing => {
        const list = Array.isArray(existing) ? (existing as readonly Reference[]) : [];
        return list.some(r => r.__ref === ref.__ref) ? list : [...list, ref];
      },
    },
  });
}

/**
 * Evicting the card is enough: Apollo leaves refs to missing objects out of list reads, and the ref
 * that stays in Board.cards is what puts the card back in place when the delete is undone.
 */
export function removeCard(cache: ApolloCache<unknown>, cardId: string) {
  const id = cache.identify({ __typename: 'Card', id: cardId });
  if (id) cache.evict({ id });
}
