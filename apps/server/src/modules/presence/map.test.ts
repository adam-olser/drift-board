import { describe, expect, it } from 'vitest';
import * as presence from './map';

const seat = (sessionId: string, conn: object = {}): presence.Seat => ({
  conn,
  peer: { sessionId, name: sessionId, color: '#fff' },
});
const names = (peers: { sessionId: string }[] | null) => peers?.map(p => p.sessionId);

describe('presence map', () => {
  it('join adds a peer, leave removes it, a repeated leave is null', () => {
    const ada = seat('ada');
    const mk = seat('mk');
    expect(names(presence.join('b1', ada))).toEqual(['ada']);
    expect(names(presence.join('b1', mk))).toEqual(['ada', 'mk']);
    expect(names(presence.leave('b1', ada))).toEqual(['mk']);
    expect(presence.leave('b1', ada)).toBeNull();
    expect(names(presence.leave('b1', mk))).toEqual([]);
  });

  it('two tabs of one session are one peer, online until the last tab leaves', () => {
    const tab1 = seat('ada');
    const tab2 = seat('ada');
    presence.join('b2', tab1);
    expect(names(presence.join('b2', tab2))).toEqual(['ada']);
    expect(names(presence.leave('b2', tab1))).toEqual(['ada']);
    expect(names(presence.leave('b2', tab2))).toEqual([]);
  });

  it('setViewing marks only that connection, and an open card beats an idle tab', () => {
    const conn = {};
    presence.join('b3', seat('ada'));
    presence.join('b3', seat('ada', conn));
    expect(presence.setViewing('b3', conn, 'card-1')?.[0]?.viewingCardId).toBe('card-1');
    expect(presence.setViewing('b3', conn, null)?.[0]?.viewingCardId).toBeNull();
    expect(presence.setViewing('b3', {}, 'card-1')).toBeNull();
    expect(presence.setViewing('nowhere', conn, 'card-1')).toBeNull();
  });
});
