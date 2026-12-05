import { motion } from 'motion/react';
import type { Card } from '../../game/cards';
import { cardLabel } from '../../game/cards';
import { cx } from '../../lib/cx';
import { PlayingCard } from '../cards/PlayingCard';
import styles from './HandFan.module.css';

type HandFanProps = {
  cards: Card[];
  selectedIds: string[];
  flippedIds: string[];
  onSelect: (card: Card) => void;
  disabled?: boolean;
  className?: string;
  dealId?: number;
};

export function HandFan({
  cards,
  selectedIds,
  flippedIds,
  onSelect,
  disabled = false,
  className,
  dealId = 0,
}: HandFanProps) {
  const count = cards.length;
  const spread = Math.min(46, Math.max(0, (count - 1) * 7));
  const step = count > 1 ? spread / (count - 1) : 0;

  return (
    <div className={cx(styles.fan, className)} aria-label="Your hand">
      {cards.map((card, index) => {
        const angle = -spread / 2 + index * step;
        const selected = selectedIds.includes(card.id);
        const faceDown = flippedIds.includes(card.id);

        return (
          <motion.div
            // A new deal id remounts the hand so the deal animation replays.
            key={`${dealId}-${card.id}`}
            className={styles.slot}
            layout
            initial={{ opacity: 0, y: 78, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{
              layout: { type: 'spring', stiffness: 300, damping: 30 },
              delay: Math.min(index * 0.055, 0.6),
              duration: 0.46,
              ease: [0.2, 0.8, 0.2, 1],
            }}
            style={{ zIndex: selected ? 40 : index + 1 }}
          >
            <div className={styles.angle} style={{ transform: `rotate(${angle}deg)` }}>
              <motion.div
                key={faceDown ? 'down' : 'up'}
                className={styles.faceSwap}
                initial={{ rotateY: faceDown ? -100 : 100, opacity: 0.4 }}
                animate={{ rotateY: 0, opacity: 1 }}
                transition={{ duration: 0.32, ease: 'easeOut' }}
              >
                <PlayingCard
                  card={card}
                  faceDown={faceDown}
                  selected={selected}
                  onClick={() => onSelect(card)}
                  disabled={disabled}
                  label={`${cardLabel(card)}${selected ? ', selected' : ''}`}
                />
              </motion.div>
            </div>
          </motion.div>
        );
      })}
      {count === 0 ? <p className={styles.empty}>Your hand is empty.</p> : null}
    </div>
  );
}
