import type { CSSProperties } from 'react';
import {
  cardLabel,
  isRed,
  type Card,
  type Rank,
  type StandardCard,
} from '../../game/cards';
import { cx } from '../../lib/cx';
import { CardBack } from './CardBack';
import { CourtArt } from './CourtArt';
import { JokerArt } from './JokerArt';
import { SuitPip } from './SuitPip';
import styles from './PlayingCard.module.css';

type PipPosition = {
  x: number;
  y: number;
  flip?: boolean;
  size?: number;
};

const PIP_LAYOUT: Record<Exclude<Rank, 'A' | 'J' | 'Q' | 'K'>, PipPosition[]> = {
  '2': [
    { x: 50, y: 26 },
    { x: 50, y: 74, flip: true },
  ],
  '3': [
    { x: 50, y: 24 },
    { x: 50, y: 50 },
    { x: 50, y: 76, flip: true },
  ],
  '4': [
    { x: 32, y: 25 },
    { x: 68, y: 25 },
    { x: 32, y: 75, flip: true },
    { x: 68, y: 75, flip: true },
  ],
  '5': [
    { x: 32, y: 25 },
    { x: 68, y: 25 },
    { x: 50, y: 50 },
    { x: 32, y: 75, flip: true },
    { x: 68, y: 75, flip: true },
  ],
  '6': [
    { x: 32, y: 22 },
    { x: 68, y: 22 },
    { x: 32, y: 50 },
    { x: 68, y: 50 },
    { x: 32, y: 78, flip: true },
    { x: 68, y: 78, flip: true },
  ],
  '7': [
    { x: 32, y: 22 },
    { x: 68, y: 22 },
    { x: 50, y: 36, size: 16 },
    { x: 32, y: 50 },
    { x: 68, y: 50 },
    { x: 32, y: 78, flip: true },
    { x: 68, y: 78, flip: true },
  ],
  '8': [
    { x: 32, y: 22 },
    { x: 68, y: 22 },
    { x: 50, y: 36, size: 16 },
    { x: 32, y: 50 },
    { x: 68, y: 50 },
    { x: 50, y: 64, flip: true, size: 16 },
    { x: 32, y: 78, flip: true },
    { x: 68, y: 78, flip: true },
  ],
  '9': [
    { x: 32, y: 18, size: 16 },
    { x: 68, y: 18, size: 16 },
    { x: 32, y: 40, size: 16 },
    { x: 68, y: 40, size: 16 },
    { x: 50, y: 51, size: 17 },
    { x: 32, y: 62, flip: true, size: 16 },
    { x: 68, y: 62, flip: true, size: 16 },
    { x: 32, y: 84, flip: true, size: 16 },
    { x: 68, y: 84, flip: true, size: 16 },
  ],
  '10': [
    { x: 32, y: 16, size: 15 },
    { x: 68, y: 16, size: 15 },
    { x: 50, y: 30, size: 15 },
    { x: 32, y: 38, size: 15 },
    { x: 68, y: 38, size: 15 },
    { x: 32, y: 62, flip: true, size: 15 },
    { x: 68, y: 62, flip: true, size: 15 },
    { x: 50, y: 70, flip: true, size: 15 },
    { x: 32, y: 84, flip: true, size: 15 },
    { x: 68, y: 84, flip: true, size: 15 },
  ],
};

type PlayingCardProps = {
  card: Card;
  faceDown?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  className?: string;
  style?: CSSProperties;
  label?: string;
  decorative?: boolean;
};

export function PlayingCard({
  card,
  faceDown = false,
  selected = false,
  dimmed = false,
  disabled = false,
  onClick,
  className,
  style,
  label,
  decorative = false,
}: PlayingCardProps) {
  const interactive = Boolean(onClick);
  const classes = cx(
    styles.card,
    selected && styles.selected,
    dimmed && styles.dimmed,
    faceDown && styles.faceDown,
    interactive && styles.interactive,
    className,
  );

  const content = faceDown ? (
    <div className={styles.backWrap}>
      <CardBack />
    </div>
  ) : (
    <CardFace card={card} />
  );

  return (
    <div
      className={classes}
      style={style}
      data-selected={selected ? 'true' : undefined}
      data-dimmed={dimmed ? 'true' : undefined}
      data-interactive={interactive ? 'true' : undefined}
    >
      {interactive ? (
        <button
          type="button"
          className={styles.hit}
          onClick={onClick}
          disabled={disabled}
          aria-label={label ?? cardLabel(card)}
          aria-pressed={selected}
          aria-hidden={decorative ? true : undefined}
          tabIndex={decorative ? -1 : undefined}
        >
          {content}
        </button>
      ) : (
        <div className={styles.staticFace} aria-hidden={decorative ? true : undefined}>
          {content}
        </div>
      )}
    </div>
  );
}

function CardFace({ card }: { card: Card }) {
  if (card.kind === 'joker') {
    return (
      <div className={cx(styles.face, styles.jokerFace)}>
        <span className={cx(styles.corner, styles.cornerTL, styles.jokerCorner)}>
          <span className={styles.jokerStar}>★</span>
          <span className={styles.jokerWord}>JOKER</span>
        </span>
        <span className={cx(styles.corner, styles.cornerBR, styles.jokerCorner)}>
          <span className={styles.jokerStar}>★</span>
          <span className={styles.jokerWord}>JOKER</span>
        </span>
        <div className={styles.jokerArt}>
          <JokerArt />
        </div>
      </div>
    );
  }

  return (
    <div className={cx(styles.face, isRed(card) ? styles.red : styles.black)}>
      <span className={cx(styles.corner, styles.cornerTL)}>
        <span className={styles.rank}>{card.rank}</span>
        <span className={styles.cornerSuit}>
          <SuitPip suit={card.suit} />
        </span>
      </span>
      <span className={cx(styles.corner, styles.cornerBR)}>
        <span className={styles.rank}>{card.rank}</span>
        <span className={styles.cornerSuit}>
          <SuitPip suit={card.suit} />
        </span>
      </span>

      {card.rank === 'A' ? (
        <span className={styles.ace}>
          <SuitPip suit={card.suit} />
        </span>
      ) : card.rank === 'J' || card.rank === 'Q' || card.rank === 'K' ? (
        <div className={styles.court}>
          <CourtArt rank={card.rank} suit={card.suit} />
        </div>
      ) : (
        <div className={styles.pipField}>
          {PIP_LAYOUT[card.rank].map((pip, index) => (
            <span
              key={`${card.id}-${index}`}
              className={styles.pip}
              style={{
                left: `${pip.x}%`,
                top: `${pip.y}%`,
                width: `${pip.size ?? 19}%`,
                transform: `translate(-50%, -50%)${pip.flip ? ' rotate(180deg)' : ''}`,
              }}
            >
              <SuitPip suit={card.suit} />
            </span>
          ))}
        </div>
      )}

      <span className={styles.footerMark} aria-hidden="true">
        <SuitPip suit={card.suit} />
      </span>
    </div>
  );
}

export type { StandardCard };
