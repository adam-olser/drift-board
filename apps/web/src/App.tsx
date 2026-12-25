import { ApolloProvider } from '@apollo/client';
import { observer } from 'mobx-react-lite';
import { useEffect, useMemo, useState } from 'react';
import { createApolloClient } from './apollo/client';
import { keepSnapshot } from './apollo/snapshot';
import { Loading } from './Loading';
import { Board } from './features/board/Board';
import { CardPanel } from './features/board/CardPanel';
import {
  EMPTY_FILTER,
  isFilterActive,
  matchesFilter,
  type BoardFilter,
} from './features/board/filter';
import { FilterBar } from './features/board/FilterBar';
import { useBoard } from './features/board/useBoard';
import { useBoardEvents } from './features/board/useBoardEvents';
import { Home } from './features/boards/Home';
import { rememberBoard } from './features/boards/recent';
import { NameDialog } from './features/session/NameDialog';
import { SignInDialog } from './features/session/SignInDialog';
import { useViewer } from './features/session/useViewer';
import { Header } from './features/sync/Header';
import { SyncLog } from './features/sync/SyncLog';
import { syncStore } from './features/sync/SyncStore';
import { Toasts } from './features/sync/Toasts';
import { boardPath, cardPath, navigate, useRoute } from './router';
import styles from './App.module.css';

interface BoardScreenProps {
  slug: string;
  /** /b/:slug/c/:key renders that card as a page instead of the board. */
  cardKey: string | null;
  viewer: ReturnType<typeof useViewer>;
  onSignIn: () => void;
}

const BoardScreen = observer(function BoardScreen({
  slug,
  cardKey,
  viewer,
  onSignIn,
}: BoardScreenProps) {
  const {
    board,
    labels,
    loading,
    error,
    move,
    create,
    rename,
    edit,
    remove,
    addLabel,
    removeLabel,
    tailPosition,
  } = useBoard(slug);
  const [filter, setFilter] = useState<BoardFilter>(EMPTY_FILTER);
  const [openId, setOpenId] = useState<string | null>(null);
  const open = openId ? (board?.cards.find(c => c.id === openId) ?? null) : null;
  const page = cardKey ? (board?.cards.find(c => c.key === cardKey) ?? null) : null;
  useBoardEvents(board?.id, (cardKey ? page : open)?.id ?? null);
  const name = board?.name;
  useEffect(() => {
    if (name) rememberBoard({ slug, name });
  }, [slug, name]);
  // With a snapshot there is a board to show while (or even if) the network does not answer.
  if (loading && !board) return <Loading />;
  if (error && !board) {
    return (
      <p className={styles.status}>
        Could not load the board: {error.message}{' '}
        <button type="button" onClick={() => location.reload()}>
          Retry
        </button>
      </p>
    );
  }
  if (!board) {
    return (
      <p className={styles.status}>
        No board at /b/{slug}. Check the link, or{' '}
        <a
          href="/"
          onClick={e => {
            e.preventDefault();
            navigate('/');
          }}
        >
          start from the home page
        </a>
        .
      </p>
    );
  }
  const columns = [...board.columns].sort((a, b) => a.position - b.position);
  // Everyone assignable: connected peers (live) plus anyone who has ever edited a card here
  // (may be offline now), deduped by session id, connected peers' colours winning.
  const peerMap = new Map(board.cards.map(c => [c.updatedBy.sessionId, c.updatedBy]));
  const asPeer = (sessionId: string, name: string, color: string) =>
    peerMap.set(sessionId, { __typename: 'Peer', sessionId, name, color });
  for (const p of syncStore.peers) asPeer(p.sessionId, p.name, p.color);
  if (viewer.session) asPeer(viewer.session.id, viewer.session.displayName, viewer.session.color);
  const peers = [...peerMap.values()];
  const active = isFilterActive(filter);
  const matched = board.cards.filter(c => matchesFilter(c, filter));
  const visibleIds = active ? new Set(matched.map(c => c.id)) : undefined;
  const panelFor = (card: NonNullable<typeof open>, full: boolean) => (
    <CardPanel
      key={card.id}
      card={card}
      columns={columns}
      peers={peers}
      boardLabels={labels}
      full={full}
      fullHref={cardPath(slug, card.key)}
      boardHref={boardPath(slug)}
      onClose={() => (full ? navigate(boardPath(slug)) : setOpenId(null))}
      onSave={fields => edit(card, fields)}
      onMove={columnId => void move(card, { columnId, position: tailPosition(columnId) })}
      onDelete={() => {
        if (full) navigate(boardPath(slug));
        else setOpenId(null);
        remove(card);
      }}
      onAddLabel={(name, color) => addLabel(card, name, color)}
      onRemoveLabel={labelId => void removeLabel(card, labelId)}
    />
  );
  return (
    <>
      <title>{`${cardKey && page ? `${page.key} ${page.title} · ` : ''}${board.name} · Driftboard`}</title>
      <Header
        slug={slug}
        boardName={board.name}
        session={viewer.session}
        onSignIn={onSignIn}
        onLogOut={() => void viewer.logOut()}
      />
      {cardKey ? (
        <div className={styles.body}>
          {page ? (
            panelFor(page, true)
          ) : (
            <p className={styles.status}>
              No card {cardKey} on this board.{' '}
              <a
                href={boardPath(slug)}
                onClick={e => {
                  e.preventDefault();
                  navigate(boardPath(slug));
                }}
              >
                Back to the board
              </a>
            </p>
          )}
        </div>
      ) : (
        <div className={styles.body}>
          <div className={styles.main}>
            <FilterBar
              filter={filter}
              onChange={setFilter}
              peers={peers}
              boardLabels={labels}
              matchCount={matched.length}
              totalCount={board.cards.length}
            />
            <Board
              board={board}
              onMove={(card, plan) => void move(card, plan)}
              onCreate={create}
              onRename={(card, title) => void rename(card, title)}
              onDelete={remove}
              onOpen={card => setOpenId(card.id)}
              visibleIds={visibleIds}
            />
            <SyncLog />
          </div>
          {open ? panelFor(open, false) : null}
        </div>
      )}
    </>
  );
});

function Screen() {
  const route = useRoute();
  const viewer = useViewer();
  const { board } = useBoard(route.kind === 'board' ? route.slug : '');
  const [signIn, setSignIn] = useState(false);
  if (viewer.loading) return <Loading />;
  return (
    <>
      {route.kind === 'board' ? (
        <BoardScreen
          slug={route.slug}
          cardKey={route.cardKey}
          viewer={viewer}
          onSignIn={() => setSignIn(true)}
        />
      ) : (
        <Home
          session={viewer.session}
          onSignIn={() => setSignIn(true)}
          onLogOut={() => void viewer.logOut()}
        />
      )}
      {signIn ? (
        <SignInDialog
          busy={viewer.busy}
          errorMessage={viewer.authError}
          onLogIn={viewer.logIn}
          onSignUp={viewer.signUp}
          onClose={() => setSignIn(false)}
          guestOption={!viewer.session}
        />
      ) : viewer.session ? null : (
        <NameDialog
          boardName={board?.name}
          busy={viewer.starting}
          errorMessage={viewer.startError}
          onSubmit={viewer.startGuestSession}
          onSignIn={() => setSignIn(true)}
        />
      )}
    </>
  );
}

export function App() {
  const client = useMemo(() => createApolloClient(), []);
  // why: attach here, not inside createApolloClient — StrictMode runs the memo factory twice
  // in dev and keeps only one client; the store must hold that one.
  useEffect(() => {
    syncStore.attach(client);
    return keepSnapshot(client.cache);
  }, [client]);
  return (
    <ApolloProvider client={client}>
      <div className={styles.shell}>
        <Screen />
        <Toasts />
      </div>
    </ApolloProvider>
  );
}
