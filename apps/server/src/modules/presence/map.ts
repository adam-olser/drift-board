import type { Presence } from '../../gql/types';

/** One live boardEvents subscription. A person with two tabs open has two seats. */
export interface Seat {
  /** The socket's shared context object; identifies which tab a setViewing came from. */
  conn: object;
  peer: Presence;
}

/** Ephemeral, in-process: who is connected to which board. Never touches Postgres (PLAN.md). */
const boards = new Map<string, Set<Seat>>();

export function join(boardId: string, seat: Seat): Presence[] {
  let seats = boards.get(boardId);
  if (!seats) boards.set(boardId, (seats = new Set()));
  seats.add(seat);
  return list(boardId);
}

/** The remaining peers, or null when the seat was already gone. */
export function leave(boardId: string, seat: Seat): Presence[] | null {
  const seats = boards.get(boardId);
  if (!seats?.delete(seat)) return null;
  if (seats.size === 0) boards.delete(boardId);
  return list(boardId);
}

/** One entry per person: their seats collapse, and a tab with a card open wins over an idle one. */
export function list(boardId: string): Presence[] {
  const peers = new Map<string, Presence>();
  for (const { peer } of boards.get(boardId) ?? []) {
    if (!peers.get(peer.sessionId)?.viewingCardId) peers.set(peer.sessionId, peer);
  }
  return [...peers.values()];
}

/** Card-level presence (T9.1): null clears. Returns the peers, or null when not on the board. */
export function setViewing(
  boardId: string,
  conn: object,
  cardId: string | null
): Presence[] | null {
  const mine = [...(boards.get(boardId) ?? [])].filter(seat => seat.conn === conn);
  if (mine.length === 0) return null;
  for (const seat of mine) seat.peer.viewingCardId = cardId;
  return list(boardId);
}
