import type {
  ApolloCache,
  ApolloClient,
  DocumentNode,
  OperationVariables,
  TypedDocumentNode,
  Unmasked,
} from '@apollo/client';
import { loadOutbox } from '@/features/sync/outbox';
import {
  AddLabelDocument,
  CreateCardDocument,
  DeleteCardDocument,
  MoveCardDocument,
  RemoveLabelDocument,
  RestoreCardDocument,
  UpdateCardDocument,
  type CardFieldsFragment,
} from '@/gql/graphql';
import { appendCard, removeCard } from './cardList';

/** Only create and delete touch Board.cards; every other result normalises by id. */
function updateLists(
  cache: ApolloCache<unknown>,
  { data }: { data?: unknown },
  { variables }: { variables?: OperationVariables | undefined }
) {
  const result = (data ?? {}) as { createCard?: CardFieldsFragment; deleteCard?: string };
  if (result.createCard) appendCard(cache, String(variables?.['boardId']), result.createCard);
  if (result.deleteCard) removeCard(cache, result.deleteCard);
}

/**
 * The one way a card mutation is sent, live or restored after a reload. Resolves to undefined when
 * it was rejected: errorLink has already raised the toast and Apollo has dropped the layer.
 */
export function runCardOp<TData, TVars extends OperationVariables>(
  client: ApolloClient<unknown>,
  mutation: TypedDocumentNode<TData, TVars>,
  variables: TVars,
  optimisticResponse: TData,
  context: Record<string, unknown> = {}
): Promise<TData | undefined> {
  return client
    .mutate<TData, TVars>({
      mutation,
      variables,
      // why: masking is off, so Unmasked<TData> is TData; TypeScript cannot see that for a generic.
      optimisticResponse: optimisticResponse as Unmasked<TData>,
      update: updateLists,
      context,
    })
    .then(
      result => result.data ?? undefined,
      () => undefined
    );
}

const DOCUMENTS: Record<string, DocumentNode> = {
  MoveCard: MoveCardDocument,
  UpdateCard: UpdateCardDocument,
  CreateCard: CreateCardDocument,
  DeleteCard: DeleteCardDocument,
  RestoreCard: RestoreCardDocument,
  AddLabel: AddLabelDocument,
  RemoveLabel: RemoveLabelDocument,
};

/** Send again whatever the last page still had queued. Same opIds, so a double send is harmless. */
export function restoreOutbox(client: ApolloClient<unknown>): void {
  for (const saved of loadOutbox()) {
    const document = DOCUMENTS[saved.op] as TypedDocumentNode<unknown> | undefined;
    if (document)
      void runCardOp(client, document, saved.variables, saved.optimistic, { restored: true });
  }
}
