/** Boards opened in this browser. The link is the only way in, so losing it would lose the board. */
export interface RecentBoard {
  slug: string;
  name: string;
}

const KEY = 'driftboard.recent';
const MAX = 8;

/** Seeded in every database (db/seed.sql); somewhere to look around without creating anything. */
export const DEMO_BOARD: RecentBoard = { slug: '7f3k2', name: 'Client site redesign' };

export function recentBoards(): RecentBoard[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]') as RecentBoard[];
  } catch {
    return [];
  }
}

export function rememberBoard({ slug, name }: RecentBoard): void {
  try {
    const others = recentBoards().filter(b => b.slug !== slug);
    localStorage.setItem(KEY, JSON.stringify([{ slug, name }, ...others].slice(0, MAX)));
  } catch {
    // private mode: nothing is remembered, the link still works
  }
}
