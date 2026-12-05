import { useState, type FormEvent } from 'react';
import { Link, useRouter } from '../app/router';
import { Sigil } from '../components/avatars/Sigil';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/Field';
import { Icon } from '../components/ui/Icon';
import { Switch } from '../components/ui/Switch';
import { cx } from '../lib/cx';
import { saveRoomMeta } from '../lib/room';
import { useProfile } from '../state/profile';
import { useMultiplayer } from '../state/multiplayer';
import { useToast } from '../state/toast';
import styles from './RoomScreen.module.css';

const SEAT_CHOICES = [3, 4, 5, 6, 7, 8] as const;

export function CreateRoomScreen() {
  const { profile, update } = useProfile();
  const { navigate } = useRouter();
  const { notify } = useToast();
  const { createRoom } = useMultiplayer();

  const [name, setName] = useState(profile.name === 'Guest' ? '' : profile.name);
  const [roomName, setRoomName] = useState('');
  const [seats, setSeats] = useState<number>(6);
  const [voice, setVoice] = useState(false);
  const [spectators, setSpectators] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const displayName = name.trim() || 'Your place';
  const seed = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'guest';

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = name.trim();

    if (cleaned.length < 2) {
      setError('Choose a name of at least two characters.');
      return;
    }
    if (cleaned.length > 24) {
      setError('Keep your name to twenty-four characters or fewer.');
      return;
    }

    setError(null);

    try {
      const code = await createRoom(cleaned, seats);
      update({ name: cleaned, sigilSeed: seed });
      saveRoomMeta({
        code,
        name: roomName.trim() || 'The back room',
        seats,
        spectators,
        voice,
        host: cleaned,
        createdAt: Date.now(),
      });
      notify('Room opened. Share the code when your guests arrive.');
      navigate(`/lobby/${code}`);
    } catch (createError) {
      setError(createError instanceof Error ? createError.message : 'The room could not be opened.');
    }
  };

  return (
    <div className={styles.layout}>
      <div className={styles.backRow}>
        <Link to="/" className={styles.backLink}>
          <Icon name="arrowLeft" size={14} />
          Back to the salon
        </Link>
      </div>

      <div className={styles.grid}>
        <section className={styles.card}>
          <p className={styles.eyebrow}>Set the table</p>
          <h1 className={styles.title}>Open a private room</h1>
          <p className={styles.lede}>
            Name the evening and choose how many chairs to set. Nothing is dealt until everyone has
            arrived.
          </p>

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <div className={styles.formRow}>
              <TextField
                label="Your name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (error) setError(null);
                }}
                placeholder="How the table should address you"
                autoComplete="nickname"
                maxLength={24}
                hint="Shown to everyone at the table."
                {...(error ? { error } : {})}
              />
              <TextField
                label="Room name"
                value={roomName}
                onChange={(event) => setRoomName(event.target.value)}
                placeholder="The back room"
                maxLength={32}
                hint="Optional. A private name for this table."
              />
            </div>

            <fieldset className={styles.seatField}>
              <legend className={styles.seatLegend}>Seats</legend>
              <div className={styles.seatOptions}>
                {SEAT_CHOICES.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    className={cx(styles.seatButton, seats === choice && styles.seatActive)}
                    aria-pressed={seats === choice}
                    aria-label={`${choice} players`}
                    onClick={() => setSeats(choice)}
                  >
                    {choice}
                  </button>
                ))}
              </div>
              <p className={styles.helper}>
                Three to eight players, including you. Empty seats stay open until you begin.
              </p>
            </fieldset>

            <div className={styles.switches}>
              <Switch
                label="Voice channel"
                checked={voice}
                onChange={setVoice}
                hint="Reserved for a future voice room. Voice is not part of online play yet."
              />
              <Switch
                label="Allow spectators"
                checked={spectators}
                onChange={setSpectators}
                hint="Let late arrivals watch the table without taking a seat."
              />
            </div>

            <div className={styles.notice}>
              <Icon name="lock" size={16} />
              <p>
                Rooms are invite-only. The room is opened on the Joker&apos;s Table server when you open
                it; share the code when your guests arrive.
              </p>
            </div>

            <div className={styles.actions}>
              <Button type="submit" size="lg" iconRight="chevronRight">
                Open the room
              </Button>
            </div>
          </form>
        </section>

        <aside className={styles.aside} aria-label="Room preview">
          <div className={styles.asideCard}>
            <div className={styles.asideHead}>
              <span className={styles.chip}>Preview invitation</span>
              <Icon name="cards" size={18} />
            </div>

            <div className={styles.host}>
              <span className={styles.hostSigil}>
                <Sigil seed={seed} name={displayName} />
              </span>
              <div>
                <span className={styles.hostLabel}>Host</span>
                <p className={styles.hostName}>{displayName}</p>
              </div>
            </div>

            <div className={styles.asideList}>
              <div className={styles.asideRow}>
                <span>Room</span>
                <strong>{roomName.trim() || 'The back room'}</strong>
              </div>
              <div className={styles.asideRow}>
                <span>Seats</span>
                <strong>{seats} players</strong>
              </div>
              <div className={styles.asideRow}>
                <span>Access</span>
                <strong>Invite only</strong>
              </div>
              <div className={styles.asideRow}>
                <span>Voice</span>
                <strong>{voice ? 'After the deal' : 'Off'}</strong>
              </div>
              <div className={styles.asideRow}>
                <span>Spectators</span>
                <strong>{spectators ? 'Allowed' : 'Closed'}</strong>
              </div>
            </div>

            <p className={styles.asideNote}>
              Your eight-character code is minted when the room opens on the server. Anyone with
              the code can take an open seat until the host starts the table.
            </p>
            <div className={styles.miniCode}>•••• ••••</div>
          </div>

          <p className={styles.quote}>
            “A good table is not the one with the best cards. It is the one that keeps you guessing.”
          </p>
        </aside>
      </div>
    </div>
  );
}
