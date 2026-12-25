import { describe, expect, it } from 'vitest';
import { changedFields, clashes, typeInto } from './draft';

const card = { title: 'Nav', description: 'old' };

describe('panel drafts', () => {
  it('keeps the first base while typing and sends only what changed', () => {
    let draft = typeInto({}, card, 'description', 'new');
    draft = typeInto(draft, { ...card, description: 'theirs' }, 'description', 'newer');
    expect(draft.description).toEqual({ value: 'newer', base: 'old' });
    expect(changedFields(draft, card)).toEqual({ description: 'newer' });
    expect(changedFields(typeInto({}, card, 'title', '  '), card)).toEqual({});
  });
  it('a clash is the same field changed elsewhere, not any new version of the card', () => {
    const draft = typeInto({}, card, 'description', 'mine');
    expect(clashes(draft, card)).toEqual([]);
    expect(clashes(draft, { ...card, title: 'Renamed' })).toEqual([]);
    expect(clashes(draft, { ...card, description: 'theirs' })).toEqual(['description']);
    expect(clashes(draft, { ...card, description: 'mine' })).toEqual([]);
  });
});
