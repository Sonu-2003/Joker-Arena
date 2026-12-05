import { motion } from 'motion/react';
import type { Card } from '../../game/cards';
import { cx } from '../../lib/cx';
import { PlayingCard } from '../cards/PlayingCard';
import styles from './DiscardPile.module.css';

type DiscardPileProps = {
  cards: Card[];
  className?: string;
};

export function DiscardPile({ cards, className }: DiscardPileProps) {
  const top = cards[cards.length - 1];
  const beneath = cards.slice(-3, -1);
  const empty = cards.length === 0;

  return (
    <div className={cx(styles.pile, className)}>
      <div className={styles.stack} aria-hidden={empty ? true : undefined}>
        {empty ? (
          <span className={styles.emptyMark}>—</span>
        ) : (
          <>
            {beneath.map((card, index) => (
              <span
                key={card.id}
                className={styles.beneath}
                style={{
                  transform: `translate(${(index - 0.5) * 5}px, ${index * -3}px) rotate(${(index - 0.5) * 7}deg)`,
                  zIndex: index + 1,
                }}
              >
                <PlayingCard card={card} decorative />
              </span>
            ))}
            {top ? (
              <motion.span
                key={top.id}
                className={styles.top}
                initial={{ opacity: 0, y: -14, rotate: -6, scale: 0.94 }}
                animate={{ opacity: 1, y: 0, rotate: -1.5, scale: 1 }}
                transition={{ type: 'spring', stiffness: 320, damping: 26 }}
              >
                <PlayingCard card={top} decorative />
              </motion.span>
            ) : null}
          </>
        )}
      </div>

      <div className={styles.caption}>
        <span className={styles.label}>Discard</span>
        <span className={styles.count}>{cards.length}</span>
      </div>
    </div>
  );
}
