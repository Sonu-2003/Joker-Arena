import { cx } from '../../lib/cx';
import { CardBack } from '../cards/CardBack';
import styles from './Deck.module.css';

type DeckProps = {
  count: number;
  onDraw: () => void;
  disabled?: boolean;
  className?: string;
};

export function Deck({ count, onDraw, disabled = false, className }: DeckProps) {
  const empty = count <= 0;

  return (
    <div className={cx(styles.deck, className)}>
      <div className={styles.stack} aria-hidden="true">
        {empty ? (
          <span className={styles.emptyMark}>?</span>
        ) : (
          [2, 1, 0].map((layer) => (
            <span
              key={layer}
              className={styles.sheet}
              style={{
                transform: `translate(${layer * 3}px, ${layer * -4}px) rotate(${layer * 1.2}deg)`,
                zIndex: 3 - layer,
              }}
            >
              <CardBack />
            </span>
          ))
        )}
      </div>

      <button
        type="button"
        className={styles.hit}
        onClick={onDraw}
        disabled={disabled || empty}
        aria-label={
          empty
            ? 'The deck is empty'
            : `Draw from the deck. ${count} ${count === 1 ? 'card' : 'cards'} remaining.`
        }
      >
        <span className={styles.hint}>{empty ? 'Empty' : 'Draw'}</span>
      </button>

      <div className={styles.caption}>
        <span className={styles.label}>Deck</span>
        <span className={styles.count}>{count}</span>
      </div>
    </div>
  );
}
