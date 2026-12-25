import type { Presence, Resolvers } from '../../gql/types';
import { unauthenticated } from '../../errors';
import type { Context } from '../../graphql';
import { publish, topic } from '../events';
import { toSession } from '../sessions/sql';
import * as presence from './map';

const announce = (boardId: string, origin: string, peers: Presence[]) =>
  publish(boardId, { boardEvents: { __typename: 'PresenceChanged', origin, peers } });

/** Presence follows the subscription: subscribing takes a seat, the stream closing gives it up. */
export const presenceResolvers = {
  Subscription: {
    boardEvents: {
      subscribe: async (_p, { boardId }, ctx: Context) => {
        if (!ctx.session || !ctx.conn || !ctx.pubsub) throw unauthenticated();
        const { id, displayName, color } = toSession(ctx.session);
        const seat = { conn: ctx.conn, peer: { sessionId: id, name: displayName, color } };
        const events = await ctx.pubsub.subscribe(topic(boardId));
        // why: `close` fires for both an unsubscribe (navigating to another board on the same
        // socket) and a dropped socket. The connection-level onDisconnect only saw the latter,
        // which left a ghost on every board but the last.
        events.once('close', () => {
          const peers = presence.leave(boardId, seat);
          if (peers) announce(boardId, id, peers);
        });
        announce(boardId, id, presence.join(boardId, seat));
        return events;
      },
    },
  },
  Mutation: {
    // The named exception to the "same path" rule: presence never touches Postgres.
    setViewing: (_p, { boardId, cardId }, ctx) => {
      if (!ctx.session || !ctx.conn) throw unauthenticated();
      const peers = presence.setViewing(boardId, ctx.conn, cardId ?? null);
      if (peers) announce(boardId, ctx.session.id, peers);
      return peers !== null;
    },
  },
} satisfies Resolvers;
