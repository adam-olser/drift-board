import type { CardFieldsFragment } from '@/gql/graphql';

type Field = 'title' | 'description';
type Text = Pick<CardFieldsFragment, Field>;

/** Unsaved panel text. Each field remembers what the card said when its typing began. */
export type Draft = { [F in Field]?: { value: string; base: string } };

export function typeInto(draft: Draft, card: Text, field: Field, value: string): Draft {
  return { ...draft, [field]: { value, base: draft[field]?.base ?? card[field] } };
}

/** What Save sends: only the fields that differ from the card, so untouched ones cannot clash. */
export function changedFields(draft: Draft, card: Text): Partial<Text> {
  const title = draft.title?.value.trim();
  const description = draft.description?.value;
  return {
    ...(title && title !== card.title ? { title } : {}),
    ...(description !== undefined && description !== card.description ? { description } : {}),
  };
}

/** Fields somebody else changed since I started typing in them, to something other than my text. */
export function clashes(draft: Draft, card: Text): Field[] {
  return (['title', 'description'] as const).filter(field => {
    const mine = draft[field];
    return mine && card[field] !== mine.base && card[field] !== mine.value;
  });
}
