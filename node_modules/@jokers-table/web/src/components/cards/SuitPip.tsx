import type { Suit } from '../../game/cards';
import styles from './SuitPip.module.css';

type SuitPipProps = {
  suit: Suit;
  className?: string;
};

export function SuitPip({ suit, className }: SuitPipProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className ? `${styles.pip} ${className}` : styles.pip}
      aria-hidden="true"
      focusable="false"
    >
      {suit === 'hearts' && (
        <path
          d="M12 21.2C10.6 20 3 14.6 3 9.5 3 6.4 5.2 4.4 7.9 4.4c1.8 0 3.2.9 4.1 2.3.9-1.4 2.3-2.3 4.1-2.3 2.7 0 4.9 2 4.9 5.1 0 5.1-7.6 10.5-9 11.7Z"
          fill="currentColor"
        />
      )}
      {suit === 'spades' && (
        <path
          d="M12 2.2c-1.1 2-4.4 4.4-6.5 6.4C2.6 11.4 3.6 16 7.5 17.2c1.6.5 3.2 0 4.3-1.2-.2 2.4-1.4 4.1-3.2 5.2h6.8c-1.8-1.1-3-2.8-3.2-5.2 1.1 1.2 2.7 1.7 4.3 1.2 3.9-1.2 4.9-5.8 2-8.6-2.1-2-5.4-4.4-6.5-6.4Z"
          fill="currentColor"
        />
      )}
      {suit === 'diamonds' && (
        <path d="M12 2 21.5 12 12 22 2.5 12Z" fill="currentColor" />
      )}
      {suit === 'clubs' && (
        <>
          <circle cx="12" cy="6.1" r="3.35" fill="currentColor" />
          <circle cx="6.2" cy="14" r="3.35" fill="currentColor" />
          <circle cx="17.8" cy="14" r="3.35" fill="currentColor" />
          <path
            d="M11 15.8h2c0 2.5.9 4.4 2.7 5.7H8.3c1.8-1.3 2.7-3.2 2.7-5.7Z"
            fill="currentColor"
          />
        </>
      )}
    </svg>
  );
}
