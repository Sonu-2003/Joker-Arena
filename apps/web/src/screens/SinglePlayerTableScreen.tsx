import { useMemo, useState, type CSSProperties } from 'react';
import { Link } from '../app/router';
import { Brand } from '../components/brand/Brand';
import { PlayingCard } from '../components/cards/PlayingCard';
import { Button } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { cardById, JOKER } from '../game/cards';
import { useProfile } from '../state/profile';
import {
  useSinglePlayer,
  type SinglePlayerCount,
} from '../lib/singlePlayerHook';
import { TableSurface } from './table/TableSurface';
import styles from './SinglePlayerTableScreen.module.css';

type SinglePlayerTableScreenProps = {
  readonly config: { playerCount: number; humanSeat: number };
};

const COUNTS: readonly SinglePlayerCount[] = [4, 6, 7, 8];

function normalizeCount(value: number): SinglePlayerCount {
  return COUNTS.includes(value as SinglePlayerCount) ? (value as SinglePlayerCount) : 4;
}

function seatName(seat: number): string {
  return `Seat ${seat + 1}`;
}

/**
 * Single-player salon. The setup panel chooses the table size and the human's
 * seat; the felt itself is the shared `TableSurface`, fed by the local engine.
 */
export function SinglePlayerTableScreen({ config }: SinglePlayerTableScreenProps) {
  const { profile } = useProfile();
  const { view, events, humanSeat, playerCount, error, start, restart, act, clearError } =
    useSinglePlayer();

  const [count, setCount] = useState<SinglePlayerCount>(() => normalizeCount(config.playerCount));
  const [seat, setSeat] = useState(() =>
    Math.min(Math.max(0, config.humanSeat), normalizeCount(config.playerCount) - 1),
  );

  const decorations = useMemo(
    () => [cardById('AS'), cardById('KH')],
    [],
  );

  if (view) {
    return (
      <>
        <TableSurface
          game={view}
          events={events}
          mySeat={humanSeat}
          spectator={false}
          connected
          tag={`Solo · ${playerCount}`}
          backTo="/"
          backLabel="Leave the solo table"
          liveLabel="Solo table"
          sourceNote="Local engine. Every opponent sees only its own hand."
          selfName={profile.name || 'You'}
          leaveTo="/"
          timed={false}
          onAct={act}
          onRestart={restart}
        />
        {error ? (
          <div className={styles.errorBanner} role="alert">
            <span>{error}</span>
            <Button size="sm" variant="ghost" onClick={clearError}>
              Dismiss
            </Button>
          </div>
        ) : null}
      </>
    );
  }

  const chooseCount = (next: SinglePlayerCount) => {
    setCount(next);
    setSeat((current) => Math.min(current, next - 1));
  };

  return (
    <div className={styles.setupScreen}>
      <header className={styles.setupBar}>
        <Link to="/" className={styles.backButton} aria-label="Back to the salon">
          <Icon name="arrowLeft" size={17} />
        </Link>
        <Brand compact />
        <span className={styles.soloTag}>Solo table</span>
      </header>

      <main className={styles.setupStage}>
        <div className={styles.feltGlow} aria-hidden="true" />
        <section className={styles.setupPanel} aria-labelledby="solo-title">
          <p className={styles.eyebrow}>A private table, dealt instantly</p>
          <h1 className={styles.title} id="solo-title">
            Sit down with the house
          </h1>
          <p className={styles.lede}>
            One human seat against the house. Every opponent holds its own hand close:
            no bot ever sees your cards, and their wagers stay sealed until the table
            asks for them.
          </p>

          <div className={styles.decor} aria-hidden="true">
            {decorations.map((card, index) => (
              <span
                key={card.id}
                className={styles.decorCard}
                style={{ '--deal-index': index } as CSSProperties}
              >
                <PlayingCard card={card} decorative />
              </span>
            ))}
            <span className={styles.decorJoker}>
              <PlayingCard card={JOKER} decorative />
            </span>
          </div>

          <fieldset className={styles.group}>
            <legend className={styles.legend}>Players at the table</legend>
            <div className={styles.optionRow}>
              {COUNTS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className={option === count ? styles.optionActive : styles.option}
                  aria-pressed={option === count}
                  onClick={() => chooseCount(option)}
                >
                  <span className={styles.optionNumber}>{option}</span>
                  <span className={styles.optionNote}>
                    {option - 1} {option - 1 === 1 ? 'opponent' : 'opponents'}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className={styles.group}>
            <legend className={styles.legend}>Your seat</legend>
            <div className={styles.seatRow}>
              {Array.from({ length: count }, (_, index) => (
                <button
                  key={index}
                  type="button"
                  className={index === seat ? styles.seatActive : styles.seat}
                  aria-pressed={index === seat}
                  onClick={() => setSeat(index)}
                >
                  <span className={styles.seatMark}>{index + 1}</span>
                  <span className={styles.seatLabel}>
                    {index === seat ? 'You' : seatName(index)}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className={styles.actions}>
            <Button
              size="lg"
              iconRight="chevronRight"
              onClick={() => start({ playerCount: count, humanSeat: seat, humanName: profile.name })}
            >
              Deal the table
            </Button>
            <Link to="/" className={styles.secondaryLink}>
              Back to the salon
            </Link>
          </div>

          {error ? (
            <p className={styles.error} role="alert">
              {error}
            </p>
          ) : null}
        </section>
      </main>
    </div>
  );
}
