import { useMemo } from 'react';
import { useSettings } from '../../state/settings';
import { cx } from '../../lib/cx';
import styles from './Atmosphere.module.css';

type AtmosphereProps = {
  variant?: 'landing' | 'room' | 'table';
  className?: string;
};

type Mote = {
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
};

function makeMotes(count: number, seed: number): Mote[] {
  let value = seed;
  const next = () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };

  return Array.from({ length: count }, () => ({
    left: next() * 100,
    top: next() * 100,
    size: 1.5 + next() * 2.6,
    duration: 14 + next() * 18,
    delay: next() * -32,
    opacity: 0.12 + next() * 0.32,
  }));
}

export function Atmosphere({ variant = 'room', className }: AtmosphereProps) {
  const { settings } = useSettings();
  const motes = useMemo(() => makeMotes(22, 0x4a4f4b), []);

  return (
    <div className={cx(styles.atmosphere, styles[variant], className)} aria-hidden="true">
      <span className={styles.glowOne} />
      <span className={styles.glowTwo} />
      <span className={styles.glowThree} />
      <span className={styles.vignette} />
      {settings.particles ? (
        <div className={styles.motes}>
          {motes.map((mote, index) => (
            <span
              key={index}
              className={styles.mote}
              style={{
                left: `${mote.left}%`,
                top: `${mote.top}%`,
                width: `${mote.size}px`,
                height: `${mote.size}px`,
                opacity: mote.opacity,
                animationDuration: `${mote.duration}s`,
                animationDelay: `${mote.delay}s`,
              }}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}
