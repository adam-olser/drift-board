import { useMutation, useQuery } from '@apollo/client';
import { useState, type FormEvent } from 'react';
import { TopBar, type AccountProps } from '@/features/sync/TopBar';
import { CreateBoardDocument, MyBoardsDocument } from '@/gql/graphql';
import { boardPath, navigate } from '@/router';
import { DEMO_BOARD, recentBoards, type RecentBoard } from './recent';
import styles from './Home.module.css';

function BoardList({ title, boards }: { title: string; boards: readonly RecentBoard[] }) {
  if (boards.length === 0) return null;
  return (
    <section className={styles.group}>
      <h2 className={styles.section}>{title}</h2>
      <ul className={styles.list}>
        {boards.map(b => (
          <li key={b.slug}>
            <a
              className={styles.item}
              href={boardPath(b.slug)}
              onClick={e => {
                if (e.metaKey || e.ctrlKey) return; // let the browser open a new tab
                e.preventDefault();
                navigate(boardPath(b.slug));
              }}
            >
              <span>{b.name}</span>
              <span className={styles.slug}>{boardPath(b.slug)}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** `/`: a New board field, the boards I made, the ones I opened by link, and a demo board. */
export function Home(account: AccountProps) {
  const { data } = useQuery(MyBoardsDocument);
  const [createBoard, { loading, error }] = useMutation(CreateBoardDocument, {
    refetchQueries: [MyBoardsDocument],
    onError: () => undefined, // rendered below from `error`
  });
  const [name, setName] = useState('');
  const mine = data?.viewer.boards ?? [];
  const known = new Set(mine.map(b => b.slug));
  const recent = recentBoards().filter(b => !known.has(b.slug));
  const demo = [DEMO_BOARD].filter(d => ![...mine, ...recent].some(b => b.slug === d.slug));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const result = await createBoard({ variables: { name: trimmed } });
    const slug = result.data?.createBoard.slug;
    if (slug) navigate(boardPath(slug));
  };

  return (
    <>
      <title>Driftboard</title>
      <TopBar {...account} />
      <main className={styles.home}>
        <div className={styles.intro}>
          <h1 className={styles.heading}>One link, one board, everyone in it.</h1>
          <p className={styles.empty}>
            Name a board and send its link to whoever you work with. They pick a name and start
            dragging cards; there is nothing to sign up for.
          </p>
        </div>
        <form className={styles.new} onSubmit={submit}>
          <input
            className={styles.input}
            placeholder="New board name"
            value={name}
            onChange={e => setName(e.target.value)}
            maxLength={80}
            aria-label="New board name"
          />
          <button type="submit" className={styles.button} disabled={loading || !name.trim()}>
            New board
          </button>
        </form>
        {error ? (
          <p className={styles.error} role="alert">
            The board was not created: {error.message}
          </p>
        ) : null}
        <BoardList title="Your boards" boards={mine} />
        <BoardList title="Recently opened" boards={recent} />
        <BoardList title="Try a demo board" boards={demo} />
      </main>
    </>
  );
}
