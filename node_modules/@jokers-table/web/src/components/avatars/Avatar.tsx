import type { CSSProperties } from 'react';
import type { VoiceState } from '../../data/mockTable';
import { cx } from '../../lib/cx';
import { Sigil } from './Sigil';
import styles from './Avatar.module.css';

type AvatarProps = {
  name: string;
  seed: string;
  size?: number;
  voice?: VoiceState;
  online?: boolean;
  className?: string;
};

export function Avatar({ name, seed, size = 52, voice = 'off', online = true, className }: AvatarProps) {
  const style = { width: size, height: size } as CSSProperties;

  return (
    <div
      className={cx(styles.avatar, voice === 'speaking' && styles.speaking, className)}
      style={style}
      aria-hidden="true"
    >
      <span className={styles.frame}>
        <Sigil seed={seed} name={name} />
      </span>
      {voice === 'speaking' ? <span className={styles.voiceRing} /> : null}
      <span className={cx(styles.presence, online ? styles.online : styles.offline)} />
    </div>
  );
}
