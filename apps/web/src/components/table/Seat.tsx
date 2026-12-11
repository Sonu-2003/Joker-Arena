import type { CSSProperties, ReactNode } from 'react';
import type { Player } from '../../data/mockTable';
import { cx } from '../../lib/cx';
import { Avatar } from '../avatars/Avatar';
import { Icon } from '../ui/Icon';
import { PlayerStatusPill } from './PlayerStatus';
import styles from './Seat.module.css';

type SeatProps = {
  player: Player;
  isTurn?: boolean;
  style?: CSSProperties;
  className?: string;
  compact?: boolean;
  /** Extra chips (resources, claims, Joker, dealer) below the status row. */
  footer?: ReactNode;
  /** When set, the seat is an actionable target (e.g. draw from this hand). */
  onSelect?: () => void;
};

export function Seat({ player, isTurn = false, style, className, compact = false, footer, onSelect }: SeatProps) {
  const out = player.status === 'eliminated';
  const offline = player.status === 'offline' || !player.connected;

  return (
    <div
      className={cx(
        styles.seat,
        isTurn && styles.turn,
        out && styles.out,
        offline && styles.offline,
        compact && styles.compact,
        onSelect && styles.actionable,
        className,
      )}
      style={style}
      {...(onSelect
        ? {
            role: 'button' as const,
            tabIndex: 0,
            'aria-label': `Draw from ${player.name}`,
            onClick: onSelect,
            onKeyDown: (event: { key: string; preventDefault: () => void }) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onSelect();
              }
            },
          }
        : {})}
    >
      <div className={styles.avatarWrap}>
        <Avatar
          name={player.name}
          seed={player.sigilSeed}
          size={compact ? 38 : 52}
          voice={player.voice}
          online={player.connected}
        />
        {player.isHost ? (
          <span className={styles.crown} title="Host" aria-label="Host">
            <Icon name="crown" size={10} />
          </span>
        ) : null}
        {isTurn ? <span className={styles.turnRing} aria-hidden="true" /> : null}
      </div>

      <div className={styles.info}>
        <div className={styles.nameRow}>
          <span className={styles.name}>{player.name}</span>
          {player.voice === 'speaking' ? (
            <span className={styles.voice} aria-label="Speaking">
              <Icon name="mic" size={10} />
            </span>
          ) : null}
        </div>
        <div className={styles.metaRow}>
          {!out ? (
            <span className={styles.count} aria-label={`${player.cardCount} cards`}>
              <Icon name="cards" size={11} />
              {player.cardCount}
            </span>
          ) : null}
          <PlayerStatusPill status={player.status} className={styles.statusPill} />
        </div>
        {footer ? <div className={styles.extra}>{footer}</div> : null}
      </div>

      {isTurn ? <span className={styles.turnLabel}>Turn</span> : null}
    </div>
  );
}
