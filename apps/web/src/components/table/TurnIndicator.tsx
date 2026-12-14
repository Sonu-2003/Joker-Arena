import { useEffect, useState } from 'react';
import { cx } from '../../lib/cx';
import { formatTimer } from '../../lib/table';
import styles from './TurnIndicator.module.css';

const RADIUS = 8;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

type TurnIndicatorProps = {
  name: string;
  seconds?: number;
  /** Multiplayer runs a real turn clock; local solo tables show no countdown. */
  timed?: boolean;
  className?: string;
};

export function TurnIndicator({ name, seconds = 30, timed = true, className }: TurnIndicatorProps) {
  const [remaining, setRemaining] = useState(seconds);

  useEffect(() => {
    if (!timed) return;
    setRemaining(seconds);
    const timer = window.setInterval(() => {
      setRemaining((current) => (current <= 1 ? seconds : current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [name, seconds, timed]);

  const progress = remaining / seconds;

  return (
    <div className={cx(styles.turn, className)} aria-label={`${name}'s turn`} title={`${name}'s turn`}>
      <span className={styles.pulse} aria-hidden="true" />
      <span className={styles.text}>
        <strong>{name}</strong>
        <span className={styles.verb}>{timed ? 'thinking' : 'playing'}</span>
      </span>
      {timed ? (
        <span className={styles.clock} aria-hidden="true">
          <svg viewBox="0 0 20 20" className={styles.ring}>
            <circle cx="10" cy="10" r={RADIUS} className={styles.track} />
            <circle
              cx="10"
              cy="10"
              r={RADIUS}
              className={styles.progress}
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={CIRCUMFERENCE * (1 - progress)}
            />
          </svg>
          <span className={styles.time}>{formatTimer(remaining)}</span>
        </span>
      ) : null}
    </div>
  );
}
