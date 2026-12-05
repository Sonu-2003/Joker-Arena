import { useMemo, useState } from 'react';
import { Link, useRouter } from '../app/router';
import { Avatar } from '../components/avatars/Avatar';
import { Button, IconButton } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { Switch } from '../components/ui/Switch';
import { PlayerStatusPill } from '../components/table/PlayerStatus';
import type { Player } from '../data/mockTable';
import { LOBBY_GUESTS } from '../data/mockTable';
import { copyText } from '../lib/storage';
import { cx } from '../lib/cx';
import { inviteText, readRoomMeta } from '../lib/room';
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
            {isYou ? 'This browser session' : 'Preview guest — no connection'}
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
  const meta = useMemo(() => readRoomMeta(code), [code]);

  const [ready, setReady] = useState(true);
  const [copied, setCopied] = useState(false);

  const seats = meta?.seats ?? 8;
  const roomName = meta?.name ?? 'The back room';
  const hostName = meta?.host ?? profile.name;
  const youAreHost = hostName === profile.name;
  const you: Player = {
    id: 'you',
    name: profile.name,
    sigilSeed: profile.sigilSeed,
    cardCount: 0,
    status: ready ? 'ready' : 'waiting',
    isHost: youAreHost,
    isYou: true,
    voice: 'off',
    connected: true,
  };

  const guestList = LOBBY_GUESTS.slice(0, Math.max(0, seats - 1));
  const guests = guestList.map((guest, index) =>
    !youAreHost && index === 0 ? { ...guest, isHost: true } : guest,
  );
  const occupied = 1 + guests.length;
  const openSeats = Math.max(0, seats - occupied);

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
          <Link to="/" className={styles.backLink}>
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
          <strong>Preview lobby.</strong> Guests below are illustrative mock players. Nothing here
          connects to a network or a real game.
        </p>
      </div>

      <div className={styles.grid}>
        <section className={styles.seatsSection} aria-labelledby="lobby-seats-title">
          <div className={styles.sectionHead}>
            <h2 className={styles.sectionTitle} id="lobby-seats-title">
              The guest list
            </h2>
            <span className={styles.seatCount}>
              {occupied} of {seats} seats
            </span>
          </div>

          <div className={styles.seatGrid}>
            <SeatTile player={you} isYou />
            {guests.map((guest) => (
              <SeatTile key={guest.id} player={guest} />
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
                  {occupied} / {seats}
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
                <dd>{meta?.voice ? 'Enabled' : 'Muted preview'}</dd>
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
                onChange={setReady}
                hint="Your seat shows ready to the host."
              />
            </div>

            <Button
              size="lg"
              iconRight="play"
              full
              onClick={() => navigate(`/table/${code}`)}
            >
              Start preview table
            </Button>
            <p className={styles.startHint}>
              The table opens with a fixed mock deal. No rules or opponents are simulated.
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
                Room settings are kept in this browser session only. Refreshing the page keeps the
                preview; closing the tab clears the invitation.
              </p>
            </div>
          </div>

          <Link to="/" className={styles.leaveLink}>
            <Icon name="arrowLeft" size={13} />
            Leave the lobby
          </Link>
        </aside>
      </div>
    </div>
  );
}
