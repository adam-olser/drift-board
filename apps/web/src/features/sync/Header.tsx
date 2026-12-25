import { observer } from 'mobx-react-lite';
import { useState } from 'react';
import { boardPath } from '@/router';
import { initials } from './initials';
import { syncStore } from './SyncStore';
import { TopBar, useClock, type AccountProps } from './TopBar';
import styles from './Header.module.css';

/** A sleeping host answers within a minute; say so only once it is clearly not a normal connect. */
const SLOW_CONNECT_MS = 3000;
const COPIED_MS = 2000;

/** The board's address is its only invitation, so copying it is one click. */
function CopyLink({ slug }: { slug: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(location.origin + boardPath(slug));
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      syncStore.toast('Could not copy. The link is in the address bar.', 'error');
    }
  };
  return (
    <button
      type="button"
      className={styles.copy}
      onClick={() => void copy()}
      title="Copy the board link: anyone with it can join"
    >
      <svg
        width="13"
        height="13"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        aria-hidden="true"
      >
        {copied ? (
          <path d="M3 8.5l3.2 3.2L13 5" />
        ) : (
          <path d="M5.5 5.5V2.5h8v8h-3M2.5 5.5h8v8h-8z" />
        )}
      </svg>
      <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
    </button>
  );
}

/** T7.1: HeaderStates 1 (online), 3 (offline + banner), 4 (syncing + banner); driven by SyncStore. */
export const Header = observer(function Header({
  slug,
  boardName,
  ...account
}: AccountProps & { slug: string; boardName: string }) {
  const { connection, peers, queue, replayProgress, offlineSince } = syncStore;
  useClock(connection === 'connecting');
  const waking = connection === 'connecting' && Date.now() - (offlineSince ?? 0) > SLOW_CONNECT_MS;
  const total = replayProgress?.total ?? queue.length;
  return (
    <>
      <TopBar
        {...account}
        left={
          <>
            <span className={styles.board}>{boardName}</span>
            <CopyLink slug={slug} />
          </>
        }
        right={
          <div className={styles.peers} aria-label="Connected peers">
            {peers.map(p => (
              <span
                key={p.sessionId}
                className={styles.chip}
                style={{ background: p.color }}
                title={p.name}
              >
                {initials(p.name)}
              </span>
            ))}
            <span className={styles.count}>
              {peers.length > 1 ? `${peers.length} online` : 'only you'}
            </span>
          </div>
        }
      />
      {waking ? (
        <div className={styles.banner} data-tone="info" role="status">
          <span>
            Waking the server up, which can take a minute. This is the board as you last saw it; you
            can keep working and it will sync.
          </span>
        </div>
      ) : null}
      {connection === 'offline' ? (
        <div className={styles.banner} data-tone="queued" role="status">
          <span>
            You're offline. Edits are kept on this device and will sync in order when the connection
            returns.
          </span>
        </div>
      ) : null}
      {connection === 'syncing' ? (
        <div className={styles.banner} data-tone="info" role="status">
          <span>
            Back online — sending {total} queued {total === 1 ? 'change' : 'changes'}, then
            refreshing the board.
          </span>
          <span className={styles.bannerNote}>
            op {Math.min((replayProgress?.done ?? 0) + 1, total)} of {total}
          </span>
        </div>
      ) : null}
    </>
  );
});
