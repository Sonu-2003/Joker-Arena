import { useState, type FormEvent } from 'react';
import { Link, useRouter } from '../app/router';
import { Button } from '../components/ui/Button';
import { TextField } from '../components/ui/Field';
import { Icon } from '../components/ui/Icon';
import { formatRoomCode } from '../lib/table';
import { readRoomMeta, saveRoomMeta } from '../lib/room';
import { useProfile } from '../state/profile';
import { useMultiplayer } from '../state/multiplayer';
import { useToast } from '../state/toast';
import styles from './RoomScreen.module.css';
import joinStyles from './JoinRoomScreen.module.css';

export function JoinRoomScreen() {
  const { profile, update } = useProfile();
  const { navigate } = useRouter();
  const { notify } = useToast();
  const { joinRoom, watchRoom } = useMultiplayer();

  const [code, setCode] = useState(() => {
    const fromQuery = new URLSearchParams(window.location.search).get('code') ?? '';
    return formatRoomCode(fromQuery);
  });
  const [name, setName] = useState(profile.name === 'Guest' ? '' : profile.name);
  const [error, setError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const handleCodeChange = (value: string) => {
    setCode(formatRoomCode(value));
    if (error) setError(null);
  };

  const pasteCode = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const next = formatRoomCode(text);
      if (next) {
        setCode(next);
        setError(null);
        notify('Code pasted.');
      } else {
        notify('The clipboard did not contain a room code.');
      }
    } catch {
      notify('Clipboard access is unavailable here.');
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanedName = name.trim();
    let invalid = false;

    if (code.length !== 8) {
      setError('Enter the complete eight-character room code.');
      invalid = true;
    } else {
      setError(null);
    }

    if (cleanedName.length < 2) {
      setNameError('Tell the table what to call you.');
      invalid = true;
    } else {
      setNameError(null);
    }

    if (invalid) return;

    const seed = cleanedName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'guest';
    update({ name: cleanedName, sigilSeed: seed });

    if (!readRoomMeta(code)) {
      saveRoomMeta({
        code,
        name: 'The back room',
        seats: 8,
        spectators: false,
        voice: false,
        host: 'Host',
        createdAt: Date.now(),
      });
    }

    try {
      await joinRoom(code, cleanedName);
      notify('Seat found. Welcome to the lobby.');
      navigate(`/lobby/${code}`);
    } catch (joinError) {
      setError(joinError instanceof Error ? joinError.message : 'The seat could not be joined.');
    }
  };

  const handleSpectate = async () => {
    if (code.length !== 8) {
      setError('Enter the complete eight-character room code.');
      return;
    }
    const cleanedName = name.trim() || 'Guest';
    if (cleanedName.length >= 2) {
      update({ name: cleanedName, sigilSeed: cleanedName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'guest' });
    }
    try {
      await watchRoom(code, cleanedName);
      notify('Watching the table. Private hands stay hidden.');
      navigate(`/table/${code}`);
    } catch (watchError) {
      setError(watchError instanceof Error ? watchError.message : 'The table could not be watched.');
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

      <div className={joinStyles.wrap}>
        <section className={styles.card}>
          <p className={styles.eyebrow}>You were expected</p>
          <h1 className={styles.title}>Join the table</h1>
          <p className={styles.lede}>
            Enter the code from your host&apos;s invitation. The code is eight characters and never
            case sensitive.
          </p>

          <form className={styles.form} onSubmit={handleSubmit} noValidate>
            <TextField
              label="Room code"
              value={code}
              onChange={(event) => handleCodeChange(event.target.value)}
              placeholder="7K3M9Q2A"
              inputMode="text"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              maxLength={8}
              mono
              className={joinStyles.codeInput}
              hint="Eight characters. Letters and numbers only."
              {...(error ? { error } : {})}
              trailing={
                <button type="button" className={joinStyles.paste} onClick={pasteCode}>
                  Paste
                </button>
              }
            />

            <TextField
              label="Your name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError(null);
              }}
              placeholder="How the table should address you"
              autoComplete="nickname"
              maxLength={24}
              hint="This is how your seat will be labelled."
              {...(nameError ? { error: nameError } : {})}
            />

            <div className={styles.notice}>
              <Icon name="lock" size={16} />
              <p>
                Rooms are invite-only. Joining connects you to the Joker&apos;s Table server, where
                the host seats players and starts the deal when everyone is ready.
              </p>
            </div>

            <div className={styles.actions}>
              <Button type="submit" size="lg" iconRight="chevronRight" full>
                Take a seat
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                iconLeft="eye"
                full
                onClick={handleSpectate}
              >
                Watch without a seat
              </Button>
            </div>
          </form>
        </section>

        <aside className={joinStyles.aside}>
          <div className={joinStyles.seatTicket} aria-hidden="true">
            <span className={joinStyles.ticketTop}>Admit one</span>
            <span className={joinStyles.ticketMark}>JT</span>
            <span className={joinStyles.ticketDots} />
            <span className={joinStyles.ticketBottom}>Joker&apos;s Table · After hours</span>
          </div>

          <p className={joinStyles.helper}>
            Hosting instead?{' '}
            <Link to="/create" className={joinStyles.helperLink}>
              Open your own room
            </Link>
          </p>
        </aside>
      </div>
    </div>
  );
}
