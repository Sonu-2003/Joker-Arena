import { useId } from 'react';
import { SUIT_SYMBOL, type Rank, type Suit } from '../../game/cards';
import styles from './CourtArt.module.css';

type CourtRank = Extract<Rank, 'J' | 'Q' | 'K'>;

type CourtArtProps = {
  rank: CourtRank;
  suit: Suit;
};

const CAPTION: Record<CourtRank, string> = {
  J: 'JACK',
  Q: 'QUEEN',
  K: 'KING',
};

export function CourtArt({ rank, suit }: CourtArtProps) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gold = `court-gold-${id}`;
  const isRed = suit === 'hearts' || suit === 'diamonds';
  const accent = isRed ? '#8a2338' : '#1a151b';

  return (
    <svg viewBox="0 0 100 120" preserveAspectRatio="xMidYMid meet" className={styles.art} aria-hidden="true">
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#d8b74a" />
          <stop offset="52%" stopColor="#a9861c" />
          <stop offset="100%" stopColor="#c9a227" />
        </linearGradient>
      </defs>

      <path
        d="M16 110V47c0-20 15-35 34-35s34 15 34 35v63"
        fill="none"
        stroke={`url(#${gold})`}
        strokeOpacity="0.32"
        strokeWidth="0.55"
      />
      <path
        d="M21 108V48c0-17 13-30 29-30s29 13 29 30v60"
        fill="none"
        stroke={`url(#${gold})`}
        strokeOpacity="0.16"
        strokeWidth="0.4"
      />

      <g fill="none" stroke={`url(#${gold})`} strokeLinecap="round" strokeLinejoin="round">
        {rank === 'K' && (
          <>
            <path
              d="M28 38 36 46 50 28 64 46 72 38 67 55H33Z"
              strokeWidth="1.05"
              strokeOpacity="0.9"
            />
            <path d="M36 46v-9M50 28v-5M64 46v-9" strokeWidth="0.55" strokeOpacity="0.7" />
            <circle cx="36" cy="47" r="1.35" fill={accent} stroke="none" />
            <circle cx="50" cy="29" r="1.55" fill={accent} stroke="none" />
            <circle cx="64" cy="47" r="1.35" fill={accent} stroke="none" />
            <path d="M33 55h34" strokeWidth="0.6" strokeOpacity="0.55" />
          </>
        )}

        {rank === 'Q' && (
          <>
            <path
              d="M30 41c4-9 11-14 20-14s16 5 20 14"
              strokeWidth="0.9"
              strokeOpacity="0.9"
            />
            <path d="M35 39 40 32M50 27v-6M65 39 60 32" strokeWidth="0.55" strokeOpacity="0.7" />
            <circle cx="40" cy="31" r="1.2" fill={accent} stroke="none" />
            <circle cx="50" cy="25" r="1.5" fill={accent} stroke="none" />
            <circle cx="60" cy="31" r="1.2" fill={accent} stroke="none" />
            <path d="M31 42c6 3 12 4 19 4s13-1 19-4" strokeWidth="0.5" strokeOpacity="0.55" />
          </>
        )}

        {rank === 'J' && (
          <>
            <path
              d="M50 22c-8 9-10 19-5 30 2-7 5-10 5-10s3 3 5 10c5-11 3-21-5-30Z"
              strokeWidth="0.9"
              strokeOpacity="0.9"
            />
            <path d="M50 24v22" strokeWidth="0.45" strokeOpacity="0.55" />
            <circle cx="50" cy="20" r="1.4" fill={accent} stroke="none" />
            <path d="M39 47c7 2 15 2 22 0" strokeWidth="0.5" strokeOpacity="0.55" />
          </>
        )}
      </g>

      <text
        x="50"
        y="85"
        textAnchor="middle"
        fill={accent}
        fontFamily="Cormorant Garamond Variable, Cormorant Garamond, Georgia, serif"
        fontWeight="600"
        fontSize="42"
        letterSpacing="0.5"
      >
        {rank}
      </text>

      <text
        x="50"
        y="99"
        textAnchor="middle"
        fill={accent}
        fillOpacity="0.7"
        fontSize="9.5"
        fontFamily="Georgia, serif"
      >
        {SUIT_SYMBOL[suit]}
      </text>

      <text
        x="50"
        y="108"
        textAnchor="middle"
        fill="#8b742a"
        fontSize="3.2"
        letterSpacing="1.1"
        fontFamily="Manrope, sans-serif"
        fontWeight="700"
      >
        {CAPTION[rank]}
      </text>

      <g stroke={`url(#${gold})`} strokeOpacity="0.45" strokeWidth="0.4" fill="none">
        <path d="M14 70c4-4 8-4 10 0-2 4-6 4-10 0Z" />
        <path d="M76 70c4-4 8-4 10 0-2 4-6 4-10 0Z" />
        <path d="M14 84c4-4 8-4 10 0-2 4-6 4-10 0Z" />
        <path d="M76 84c4-4 8-4 10 0-2 4-6 4-10 0Z" />
      </g>
    </svg>
  );
}
