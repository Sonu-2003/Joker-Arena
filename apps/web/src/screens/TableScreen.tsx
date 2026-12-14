import { useEffect } from 'react';
import { Link } from '../app/router';
import { Brand } from '../components/brand/Brand';
import { Icon } from '../components/ui/Icon';
import { useProfile } from '../state/profile';
import { useMultiplayer } from '../state/multiplayer';
import { useToast } from '../state/toast';
import { TableSurface } from './table/TableSurface';
import styles from './TableScreen.module.css';

type TableScreenProps = {
  code: string;
};

/**
 * Multiplayer table: a thin transport wrapper around the shared felt surface.
 * The single-player table renders the same surface from locally reduced state.
 */
export function TableScreen({ code }: TableScreenProps) {
  const { profile } = useProfile();
  const { notify } = useToast();
  const {
    status: connection,
    state: game,
    seat: mySeat,
    spectator,
    error,
    events,
    act,
    resume,
  } = useMultiplayer();

  useEffect(() => {
    if (error) notify(error);
  }, [error, notify]);

  // A refreshed tab has no socket yet. Reclaim the seat (or spectator view).
  useEffect(() => {
    if (connection === 'idle' && mySeat === null) {
      void resume(code, profile.name).catch((resumeError: unknown) => {
        notify(resumeError instanceof Error ? resumeError.message : 'Could not rejoin the table.');
      });
    }
  }, [code, profile.name, resume, mySeat, connection, notify]);

  if (!game) {
    return (
      <div className={styles.screen}>
        <header className={styles.tableBar}>
          <div className={styles.barLeft}>
            <Link to={`/lobby/${code}`} className={styles.backButton} aria-label="Return to the lobby">
              <Icon name="arrowLeft" size={17} />
            </Link>
            <Brand compact />
            <span className={styles.codeChip}>{code}</span>
          </div>
        </header>
        <div className={styles.waitingState} role="note">
          <p>
            <strong>Waiting for the deal.</strong>{' '}
            {connection === 'connected'
              ? 'The host starts the table from the lobby.'
              : 'Not connected — open or join the room to take your seat.'}
            {error ? ` ${error}` : ''}
          </p>
          <p>
            <Link to={`/lobby/${code}`}>Return to the lobby</Link>
          </p>
        </div>
      </div>
    );
  }

  return (
    <TableSurface
      game={game}
      events={events}
      mySeat={mySeat}
      spectator={spectator}
      connected={connection === 'connected'}
      tag={code}
      backTo={`/lobby/${code}`}
      backLabel="Return to the lobby"
      liveLabel="Live table"
      sourceNote="Live server-authoritative table."
      selfName={profile.name}
      leaveTo="/"
      onAct={act}
    />
  );
}
