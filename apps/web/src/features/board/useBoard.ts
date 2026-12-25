import { useApolloClient, useQuery } from '@apollo/client';
import { between } from '@shared/ordering';
import { runCardOp } from '@/apollo/cardOps';
import { syncStore } from '@/features/sync/SyncStore';
import {
  AddLabelDocument,
  BoardDocument,
  CreateCardDocument,
  DeleteCardDocument,
  MoveCardDocument,
  Priority,
  RemoveLabelDocument,
  RestoreCardDocument,
  UpdateCardDocument,
  ViewerDocument,
  type CardFieldsFragment,
} from '@/gql/graphql';
import type { MovePlan } from './moves';

const opId = () => crypto.randomUUID();

type Peer = CardFieldsFragment['updatedBy'];
type Label = CardFieldsFragment['labels'][number];

export interface CardEdit {
  title?: string;
  description?: string;
  priority?: CardFieldsFragment['priority'];
  /** `null` clears the due date; omit to leave it unchanged. */
  dueDate?: string | null;
  /** `null` unassigns; omit to leave it unchanged. */
  assignee?: Peer | null;
}

/**
 * The canonical board for a slug plus the card mutations, each with an optimistic layer (T5.2)
 * that the server result replaces. Errors surface as toasts via errorLink.
 */
export function useBoard(slug: string) {
  const client = useApolloClient();
  const { data, loading, error } = useQuery(BoardDocument, { variables: { slug }, skip: !slug });
  const board = data?.board ?? null;
  const viewer = useQuery(ViewerDocument).data?.viewer.session;
  const me = () => ({
    __typename: 'Peer' as const,
    sessionId: viewer?.id ?? '',
    name: viewer?.displayName ?? '',
    color: viewer?.color ?? 'transparent',
  });
  const stamp = () => ({ updatedAt: new Date().toISOString(), updatedBy: me() });

  // why: events carry cards, not the board, so a label created since the last board query is only
  // known through the cards wearing it.
  const labels = [
    ...new Map(
      [...(board?.labels ?? []), ...(board?.cards ?? []).flatMap(c => c.labels)].map(l => [l.id, l])
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));

  const move = (card: CardFieldsFragment, plan: MovePlan) =>
    runCardOp(
      client,
      MoveCardDocument,
      { opId: opId(), cardId: card.id, ...plan },
      { moveCard: [{ ...card, ...plan, ...stamp() }] }
    );

  const edit = (card: CardFieldsFragment, fields: CardEdit) => {
    const optimisticCard: CardFieldsFragment = {
      ...card,
      ...(fields.title !== undefined ? { title: fields.title } : {}),
      ...(fields.description !== undefined ? { description: fields.description } : {}),
      ...(fields.priority !== undefined ? { priority: fields.priority } : {}),
      ...(fields.dueDate !== undefined ? { dueDate: fields.dueDate } : {}),
      ...(fields.assignee !== undefined ? { assignee: fields.assignee } : {}),
      version: card.version + 1,
      ...stamp(),
    };
    return runCardOp(
      client,
      UpdateCardDocument,
      {
        opId: opId(),
        cardId: card.id,
        baseVersion: card.version,
        // why: every key here must be genuinely absent (not present-as-undefined, not null)
        // when the caller didn't touch that field. UpdateCard binds each argument to a
        // variable in one fixed document, so Apollo always sends *some* value for a key that
        // is present; JSON.stringify is the only way to actually omit it from the wire, and
        // it drops undefined-valued keys but keeps explicit null, so the key has to be left
        // out of this object entirely, not set to undefined (exactOptionalPropertyTypes
        // enforces that same distinction on the object literal). The server tells "leave
        // unchanged" (argument absent) from "clear" (explicit null) apart on that same wire
        // distinction, so sending null for an untouched field used to silently clear it —
        // title/description happened to survive because their SQL uses coalesce(null, ...),
        // but priority/dueDate/assigneeSessionId do not.
        ...(fields.title !== undefined ? { title: fields.title } : {}),
        ...(fields.description !== undefined ? { description: fields.description } : {}),
        ...(fields.priority !== undefined ? { priority: fields.priority } : {}),
        ...(fields.dueDate !== undefined ? { dueDate: fields.dueDate } : {}),
        ...(fields.assignee !== undefined
          ? { assigneeSessionId: fields.assignee?.sessionId ?? null }
          : {}),
      },
      { updateCard: optimisticCard }
    );
  };
  const rename = (card: CardFieldsFragment, title: string) => edit(card, { title });

  /** Position after the last card in a column. */
  const tailPosition = (columnId: string) => {
    const last = (board?.cards ?? [])
      .filter(c => c.columnId === columnId)
      .reduce<number | null>(
        (max, c) => (max === null || c.position > max ? c.position : max),
        null
      );
    return between(last, null);
  };

  const create = (columnId: string, title: string) => {
    if (!board) return;
    const id = crypto.randomUUID();
    const position = tailPosition(columnId);
    void runCardOp(
      client,
      CreateCardDocument,
      { opId: opId(), id, boardId: board.id, columnId, title, position },
      {
        // A placeholder key until the server assigns one.
        createCard: {
          __typename: 'Card',
          id,
          key: '···',
          title,
          description: '',
          columnId,
          position,
          priority: Priority.None,
          dueDate: null,
          assignee: null,
          labels: [],
          version: 1,
          ...stamp(),
        },
      }
    );
  };

  const restore = (card: CardFieldsFragment) =>
    runCardOp(
      client,
      RestoreCardDocument,
      { opId: opId(), cardId: card.id },
      { restoreCard: { ...card, ...stamp() } }
    );

  /** No confirmation: deletes are soft, so the toast offers the way back instead. */
  const remove = (card: CardFieldsFragment) => {
    void runCardOp(
      client,
      DeleteCardDocument,
      { opId: opId(), cardId: card.id },
      { deleteCard: card.id }
    );
    syncStore.toast(`Deleted ${card.key} “${card.title}”`, 'ok', {
      label: 'Undo',
      run: () => void restore(card),
    });
  };

  const addLabel = (card: CardFieldsFragment, name: string, color: string) => {
    const label: Label = labels.find(l => l.name.toLowerCase() === name.toLowerCase()) ?? {
      __typename: 'Label',
      id: `new:${name}`,
      name,
      color,
    };
    if (card.labels.some(l => l.id === label.id)) return;
    void runCardOp(
      client,
      AddLabelDocument,
      { opId: opId(), cardId: card.id, name, color },
      { addLabel: { ...card, labels: [...card.labels, label] } }
    );
  };

  const removeLabel = (card: CardFieldsFragment, labelId: string) =>
    runCardOp(
      client,
      RemoveLabelDocument,
      { opId: opId(), cardId: card.id, labelId },
      { removeLabel: { ...card, labels: card.labels.filter(l => l.id !== labelId) } }
    );

  return {
    board,
    labels,
    loading,
    error,
    move,
    rename,
    edit,
    create,
    remove,
    addLabel,
    removeLabel,
    tailPosition,
  };
}
