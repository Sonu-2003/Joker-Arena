import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useRouter } from '../app/router';
import { Avatar } from '../components/avatars/Avatar';
import { Button, IconButton } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { Switch } from '../components/ui/Switch';
import { PlayerStatusPill } from '../components/table/PlayerStatus';
import type { Player } from '../data/mockTable';
import { copyText } from '../lib/storage';
import { cx } from '../lib/cx';
import { inviteText, readRoomMeta } from '../lib/room';
import { useMultiplayer, type LobbyPlayer } from '../state/multiplayer';
import { useProfile } from '../state/profile';
import { useToast } from '../state/toast';
import styles from './LobbyScreen.module.css';

type LobbyScreenProps = {
  code: string;
};

type SeatTileProps = {
  player: Player;
  isYou?: boolean;
};

function SeatTile({ player, isYou = false }: SeatTileProps) {
  return (
    <article className={cx(styles.seatTile, isYou && styles.youTile)}>
      <div className={styles.seatIdentity}>
        <Avatar
          name={player.name}
          seed={player.sigilSeed}
          size={54}
          voice={player.voice}
          online={player.connected}
        />
        <div className={styles.seatNames}>
          <div className={styles.nameLine}>
            <h3 className={styles.seatName}>{player.name}</h3>
            {player.isHost ? (
              <span className={styles.hostBadge} title="Host">
                <Icon name="crown" size={9} />
                Host
              </span>
            ) : null}
            {isYou ? <span className={styles.youBadge}>You</span> : null}
          </div>
          <p className={styles.seatSource}>
            {isYou ? 'This browser · connected' : 'Connected at this table'}
          </p>
        </div>
      </div>

      <div className={styles.seatFooter}>
        <PlayerStatusPill status={player.status} />
        <span className={styles.voiceState}>
          <Icon name={player.voice === 'off' ? 'micOff' : 'mic'} size={13} />
          {player.voice === 'off' ? 'Muted' : player.voice === 'speaking' ? 'Speaking' : 'Listening'}
        </span>
      </div>
    </article>
  );
}

export function LobbyScreen({ code }: LobbyScreenProps) {
  const { profile } = useProfile();
  const { navigate } = useRouter();
  const { notify } = useToast();
  const { status, phase, error, send, isHost, seat, players } = useMultiplayer();
  const startedRef = useRef(false);
  const meta = useMemo(() => readRoomMeta(code), [code]);

  const [ready, setReady] = useState(false);
  const [copied, setCopied] = useState(false);

  const capacity = meta?.seats ?? 8;
  const roomName = meta?.name ?? 'The back room';
  const connected = status === 'connected' && seat !== null;
  // Before admission (direct visit) show only this browser's placeholder seat.
  const roster: readonly LobbyPlayer[] = players.length > 0
    ? players
    : [{ seat: seat ?? -1, name: profile.name, ready, isHost }];
  const youAreHost = isHost || (seat === null && meta?.host === profile.name);
  const hostName = roster.find((player) => player.isHost)?.name ?? meta?.host ?? 'the host';
  const occupied = roster.length;
  const openSeats = Math.max(0, capacity - occupied);
  const allReady = occupied >= 3 && roster.every((player) => player.ready);

  // Keep the switch in step with the server-broadcast ready flag for my seat.
  useEffect(() => {
    const me = players.find((player) => player.seat === seat);
    if (me) setReady(me.ready);
  }, [players, seat]);

  // The host's START deals the game; everyone is moved to the table together.
  useEffect(() => {
    if (phase === 'playing' && !startedRef.current) {
      startedRef.current = true;
      navigate(`/table/${code}`);
    }
  }, [phase, code, navigate]);

  const toggleReady = (next: boolean) => {
    setReady(next);
    if (seat !== null) {
      send({ type: 'READY', requestId: crypto.randomUUID(), seat, ready: next });
    }
  };

  const startGame = () => {
    if (!youAreHost || !allReady) return;
    send({ type: 'START', requestId: crypto.randomUUID() });
  };

  const leaveLobby = () => {
    if (seat !== null) {
      send({ type: 'LEAVE', requestId: crypto.randomUUID(), seat });
    }
  };

  const tiles = roster.map((player) => {
    const isYou = seat !== null ? player.seat === seat : player.name === profile.name;
    const tile: Player = {
      id: `seat-${player.seat}`,
      name: player.name,
      sigilSeed: isYou
        ? profile.sigilSeed
        : player.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'guest',
      cardCount: 0,
      status: player.ready ? 'ready' : 'waiting',
      isHost: player.isHost,
      isYou,
      voice: 'off',
      connected: true,
    };
    return { tile, isYou };
  });

  const copyInvite = async () => {
    const ok = await copyText(inviteText(code));
    if (ok) {
      setCopied(true);
      notify('Invitation copied to the clipboard.');
      window.setTimeout(() => setCopied(false), 2200);
    } else {
      notify('Could not copy the invitation. The code is shown above.');
    }
  };

  return (
    <div className={styles.lobby}>
      <div className={styles.top}>
        <div className={styles.heading}>
          <Link to="/" className={styles.backLink} onClick={leaveLobby}>
            <Icon name="arrowLeft" size={14} />
            Leave lobby
          </Link>
          <p className={styles.eyebrow}>Private lobby</p>
          <h1 className={styles.title}>{roomName}</h1>
          <p className={styles.sub}>
            Hosted by {hostName} <span className={styles.dot} aria-hidden="true" /> Waiting for the
            table to settle
          </p>
        </div>

        <div className={styles.codePanel}>
          <span className={styles.codeLabel}>Room code</span>
          <div className={styles.codeRow}>
            <strong className={styles.code}>{code}</strong>
            <IconButton
              icon={copied ? 'check' : 'copy'}
              label={copied ? 'Invitation copied' : 'Copy invitation'}
              variant="outline"
              onClick={copyInvite}
            />
          </div>
          <p className={styles.codeHint}>Share the code or the invitation link.</p>
        </div>
      </div>

      <div className={styles.previewBanner} role="note">
        <span className={styles.bannerDot} aria-hidden="true" />
        <p>
          {connected ? (
            <>
              <strong>Live lobby.</strong> You are seat {(seat ?? 0) + 1}
              {youAreHost ? ' · you host this table' : ''}. Share the code — the deal starts when
              at least three players are seated and everyone is ready.
            </>
          ) : (
            <>
              <strong>Not connected yet.</strong> Open a room or join with a code to take a live
              seat at this table.
            </>
          )}
        </p>
      </div>

      <div className={styles.grid}>
        <section className={styles.seatsSection} aria-labelledby="lobby-seats-title">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle} id="lobby-seats-title">
              The guest list
            </h2>
            <span className={styles.seatCount}>
              {occupied} of {capacity} seats
            </span>
          </div>

          <div className={styles.seatGrid}>
            {tiles.map(({ tile, isYou }) => (
              <SeatTile key={tile.id} player={tile} isYou={isYou} />
            ))}
            {Array.from({ length: openSeats }, (_, index) => (
              <article key={`open-${index}`} className={cx(styles.seatTile, styles.openTile)}>
                <span className={styles.openIcon} aria-hidden="true">
                  <Icon name="users" size={19} />
                </span>
                <div>
                  <h3 className={styles.openTitle}>Open seat</h3>
                  <p className={styles.openBody}>Waiting for a guest to arrive</p>
                </div>
              </article>
            ))}
          </div>

          <div className={styles.inviteStrip}>
            <div className={styles.inviteIcon} aria-hidden="true">
              <Icon name="copy" size={17} />
            </div>
            <div className={styles.inviteText}>
              <span className={styles.inviteLabel}>Invitation link</span>
              <code className={styles.inviteCode}>{`/join?code=${code}`}</code>
            </div>
            <Button variant="secondary" size="sm" iconLeft="copy" onClick={copyInvite}>
              Copy
            </Button>
          </div>
        </section>

        <aside className={styles.sidebar} aria-labelledby="lobby-settings-title">
          <div className={styles.sideCard}>
            <h2 className={styles.sideTitle} id="lobby-settings-title">
              Table details
            </h2>
            <dl className={styles.detailList}>
              <div>
                <dt>Players</dt>
                <dd>
                  {occupied} / {capacity}
                </dd>
              </div>
              <div>
                <dt>Deck</dt>
                <dd>53 cards</dd>
              </div>
              <div>
                <dt>Access</dt>
                <dd>Invite only</dd>
              </div>
              <div>
                <dt>Voice</dt>
                <dd>{meta?.voice ? 'Reserved' : 'Off'}</dd>
              </div>
              <div>
                <dt>Spectators</dt>
                <dd>{meta?.spectators ? 'Allowed' : 'Closed'}</dd>
              </div>
            </dl>

            <div className={styles.readyBlock}>
              <Switch
                label="I'm ready"
                checked={ready}
                onChange={toggleReady}
                hint="Your seat shows ready to everyone at the table."
              />
            </div>

            <Button
              size="lg"
              iconRight="play"
              full
              disabled={!youAreHost || !allReady}
              onClick={startGame}
            >
              {youAreHost ? 'Start the table' : 'Waiting for the host'}
            </Button>
            <p className={styles.startHint}>
              {error ??
                (allReady
                  ? 'Everyone is ready — the host can deal the table.'
                  : 'The deal starts when at least three players are seated and everyone is ready.')}
            </p>

            <Button variant="ghost" size="sm" full iconLeft="copy" onClick={copyInvite}>
              Copy invitation
            </Button>
          </div>

          <div className={styles.noteCard}>
            <span className={styles.noteMark} aria-hidden="true">
              ★
            </span>
            <div>
              <p className={styles.noteTitle}>A note on the room</p>
              <p className={styles.noteBody}>
                Seats and ready flags live on the server. Refreshing the lobby takes a new open
                seat; once the deal starts, closing the tab forfeits your seat.
              </p>
            </div>
          </div>

          <Link to="/" className={styles.leaveLink} onClick={leaveLobby}>
            <Icon name="arrowLeft" size={13} />
            Leave the lobby
          </Link>
        </aside>
      </div>
    </div>
  );
}
