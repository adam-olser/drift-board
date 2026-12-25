import { observer } from 'mobx-react-lite';
import { useEffect, useState, type ReactNode } from 'react';
import { AccountMenu } from '@/features/session/AccountMenu';
import type { SessionFieldsFragment } from '@/gql/graphql';
import { navigate } from '@/router';
import { setTheme, useTheme } from '@/theme';
import { Brand } from './Brand';
import { syncStore } from './SyncStore';
import styles from './Header.module.css';

export interface AccountProps {
  session: SessionFieldsFragment | null;
  onSignIn: () => void;
  onLogOut: () => void;
}

interface Props extends AccountProps {
  /** Next to the brand: the board's link and name. */
  left?: ReactNode;
  /** Before the connection pill: who else is here. */
  right?: ReactNode;
}

const pad = (n: number) => String(n).padStart(2, '0');
const mmss = (ms: number) =>
  `${pad(Math.floor(ms / 60000))}:${pad(Math.floor((ms % 60000) / 1000))}`;

/** Re-render once a second while something on screen counts time. */
export function useClock(active: boolean) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => tick(t => t + 1), 1000);
    return () => clearInterval(id);
  }, [active]);
}

const TONE = { online: 'ok', offline: 'queued', connecting: 'info', syncing: 'info' } as const;

function pillText(): string {
  const { connection, replayProgress, latencyMs, offlineSince } = syncStore;
  switch (connection) {
    case 'online':
      return `WS${latencyMs != null ? ` · ${latencyMs} ms` : ''}`;
    case 'connecting':
      return 'Connecting…';
    case 'offline':
      return `Offline${offlineSince ? ` · ${mmss(Date.now() - offlineSince)}` : ''}`;
    case 'syncing': {
      const { done, total } = replayProgress ?? { done: 0, total: 1 };
      return `Syncing ${Math.min(done + 1, total)} / ${total}`;
    }
  }
}

/** Brand, connection, theme and account: the part of the header every screen has. */
export const TopBar = observer(function TopBar({
  left,
  right,
  session,
  onSignIn,
  onLogOut,
}: Props) {
  const { connection, queue } = syncStore;
  const theme = useTheme();
  const [menu, setMenu] = useState(false);
  const user = session?.user ?? null;
  useClock(connection === 'offline');
  const tone = TONE[connection];
  return (
    <header className={styles.header} data-state={connection}>
      <div className={styles.left}>
        <a
          className={styles.brand}
          href="/"
          onClick={e => {
            e.preventDefault();
            navigate('/');
          }}
        >
          <Brand color={`var(--${tone})`} />
          Driftboard
        </a>
        {left}
      </div>
      <div className={styles.right}>
        {right}
        <span className={styles.pill} data-tone={tone} aria-label="Connection">
          <span className={styles.dot} />
          {pillText()}
        </span>
        {connection !== 'online' && connection !== 'syncing' && queue.length > 0 ? (
          <span className={styles.pill} data-tone="queued">
            {queue.length} queued
          </span>
        ) : null}
        {user ? (
          <span className={styles.email}>{user.email}</span>
        ) : session ? (
          <span className={styles.me}>guest:{session.displayName}</span>
        ) : null}
        <button
          type="button"
          className={styles.switch}
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          <span className={styles.sun}>
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <circle cx="8" cy="8" r="3" />
              <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4" />
            </svg>
          </span>
          <span className={styles.moon}>
            <svg
              width="13"
              height="13"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="M13.5 9.5A6 6 0 0 1 6.5 2.5a6 6 0 1 0 7 7z" />
            </svg>
          </span>
        </button>
        {user && session ? (
          <span className={styles.menuAnchor}>
            <button
              type="button"
              className={styles.pill}
              onClick={() => setMenu(m => !m)}
              aria-expanded={menu}
              aria-haspopup="menu"
            >
              My boards
            </button>
            {menu ? (
              <AccountMenu
                session={{ ...session, user }}
                onClose={() => setMenu(false)}
                onLogOut={onLogOut}
              />
            ) : null}
          </span>
        ) : session ? (
          <button
            type="button"
            className={styles.signIn}
            onClick={onSignIn}
            disabled={connection === 'offline'}
          >
            Sign in
          </button>
        ) : null}
      </div>
    </header>
  );
});
