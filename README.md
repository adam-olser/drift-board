# Driftboard

A small collaborative task board for a freelancer and a client, or a two-to-five person team, to coordinate work on one link with no accounts: open the board, pick a name, drag cards. It exists to demonstrate the mechanics behind a real-time, offline-tolerant sync layer, the kind of thing Linear's job description calls "a proprietary websocket data sync framework built for speed and offline support", so it is deliberately not a Linear clone and not a product: one board schema, three columns, cards with a title and a description. What it does have is built end to end and running live: GraphQL over one graphql-ws socket for queries, mutations and a per-board `boardEvents` subscription; optimistic UI through Apollo's cache with a client-generated id per card; version-checked text edits where the earlier writer wins and the loser gets a toast; an offline queue in a MobX store, mirrored to localStorage so it survives closing the tab, that replays in order on reconnect, rebasing each later edit onto the version the earlier one produced, then refetches the board; an idempotent ops ledger so a retried mutation returns its stored result; connection- and card-level presence; and a sync log you can open with ⌘. to watch all of it happen.

**Live:** https://driftboard-4yjg.onrender.com — open the same board link in two windows, pick two names. It runs on Render's free plan, so after about 15 minutes idle a first visit takes up to a minute while the server wakes. A returning visitor does not wait: a service worker opens the app, the board appears as last seen, and edits made meanwhile sync once the server answers.

## Stack, as built

React 19 + Vite, Apollo Client (cache, optimistic layer, custom link chain `lag? → error → log → queue → split(session ops → HTTP, everything else → graphql-ws)`), MobX for the sync store only, dnd-kit, CSS Modules with the tokens from `design/`. Node 22, Fastify + Mercurius (one process serves the GraphQL API, the socket and the web bundle), PostgreSQL with hand-written SQL through `pg`. Render for the app, Neon for the database. Vitest for the pure modules, the replay loop and one integration test against a Docker Postgres, run by GitHub Actions on every pull request; every milestone was verified in a real browser on the live URL.

## Run it

```
pnpm install
pnpm db:up && pnpm db:reset      # Docker Postgres with schema + seed
pnpm dev                         # API on :4000, web on :5173
pnpm test && pnpm typecheck && pnpm lint
```

Copy `.env.example` to `.env` first. `schema.sql` is the whole schema for a fresh database; an existing one is brought up to date with the dated files in `apps/server/db/migrations/`. Add `?lag=2000` to a board URL to slow every request and watch the optimistic layer work.

## Built after the core demo

Account auth (sign-up, sign-in, sign-out with `crypto.scrypt`; signing in upgrades the guest session in place, so the colour and any queued edits survive, and "My boards" lists what that account created, including boards made as a guest before signing in), card-level presence (a row shows who has the card open, the panel shows who else is looking), a phone layout (one column at a time with tabs, long-press to move), and card detail fields — priority, a due date, an assignee, and per-board labels, each version-checked through the same `updateCard` path as title and description.

Then a hardening pass over the sync layer. Catching up after a reconnect with nothing queued, two tabs of one browser, leaving a board, and edits made while a replay finishes all had gaps, now closed. The offline queue and the last-seen board outlive the tab. Deleting offers Undo instead of asking first. Unsaved text in the card panel survives a colleague changing something else on the card, and says so when they changed the same field.

## Not built

- **Orgs, roles, permissions, invitations, password reset, email verification.** Anyone with the link can edit; auth only adds "My boards".
- **Always-on hosting.** The free plan sleeps when idle (D-028); a paid instance removes the cold start.
- **Multi-instance deployment.** Pubsub and presence live in process memory, which is the honest reason Linear runs Redis and this does not.
- **Live co-editing of text.** Edits are version-checked, earlier writer wins; no CRDT, because a title is not a document.
- **Column add, rename or reorder; sub-tasks; card-level priority notifications or reminders.** Three fixed columns, on purpose; priority, due date, assignee and labels exist but nothing acts on them.

`PLAN.md` holds the reasoning, `IMPLEMENTATION.md` the task list with what was verified, `DECISIONS.md` every scope call in one dated line each.
