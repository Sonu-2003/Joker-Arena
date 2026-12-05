import { useId } from 'react';
import styles from './JokerArt.module.css';

export function JokerArt() {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const gold = `gold-${id}`;
  const mask = `mask-${id}`;
  const tear = `tear-${id}`;
  const glow = `glow-${id}`;

  return (
    <svg
      viewBox="0 0 100 150"
      preserveAspectRatio="xMidYMid meet"
      className={styles.art}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={gold} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f3e4b6" />
          <stop offset="38%" stopColor="#d8b74a" />
          <stop offset="68%" stopColor="#a9861c" />
          <stop offset="100%" stopColor="#e8d7a8" />
        </linearGradient>
        <linearGradient id={mask} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#3d0f1c" />
          <stop offset="48%" stopColor="#240812" />
          <stop offset="100%" stopColor="#10040a" />
        </linearGradient>
        <linearGradient id={tear} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#f6e7ba" />
          <stop offset="100%" stopColor="#c9a227" />
        </linearGradient>
        <radialGradient id={glow} cx="50%" cy="56%" r="58%">
          <stop offset="0%" stopColor="#c9a227" stopOpacity="0.17" />
          <stop offset="70%" stopColor="#c9a227" stopOpacity="0.03" />
          <stop offset="100%" stopColor="#c9a227" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect x="4" y="4" width="92" height="142" rx="3" fill={`url(#${glow})`} />

      <g opacity="0.42" stroke="#a9861c" strokeWidth="0.35">
        <path d="M50 20 58 33 50 46 42 33Z" fill="none" />
        <path d="M18 44 23 49 18 54 13 49Z" fill="none" />
        <path d="M82 44 87 49 82 54 77 49Z" fill="none" />
        <path d="M18 112 23 117 18 122 13 117Z" fill="none" />
        <path d="M82 112 87 117 82 122 77 117Z" fill="none" />
        <path d="M50 118 55 123 50 128 45 123Z" fill="none" />
      </g>

      <text
        x="50"
        y="16.5"
        textAnchor="middle"
        fill="#8b742a"
        fontSize="4.4"
        letterSpacing="1.6"
        fontFamily="Manrope, sans-serif"
        fontWeight="700"
      >
        THE JOKER
      </text>

      <g>
        <path
          d="M50 27c-14.4 0-25.6 4.1-28.6 13.1-3.5 10.5 1.2 25.9 7.4 36.8 5.2 9.2 13 16.2 21.2 19.1 8.2-2.9 16-9.9 21.2-19.1 6.2-10.9 10.9-26.3 7.4-36.8C75.6 31.1 64.4 27 50 27Z"
          fill={`url(#${mask})`}
          stroke={`url(#${gold})`}
          strokeWidth="1.15"
        />
        <path
          d="M25.8 44.6c8.4 1.5 13.1 5 16.5 10.1M74.2 44.6c-8.4 1.5-13.1 5-16.5 10.1"
          fill="none"
          stroke="#c9a227"
          strokeOpacity="0.5"
          strokeWidth="0.55"
          strokeLinecap="round"
        />
        <path
          d="M29.4 55.4c4.7-6.4 13.6-5.9 17.8 1.1-4.2 5.3-13.1 5.8-17.8-1.1Z"
          fill="#07050a"
          stroke="#d8b74a"
          strokeOpacity="0.65"
          strokeWidth="0.45"
        />
        <path
          d="M70.6 55.4c-4.7-6.4-13.6-5.9-17.8 1.1 4.2 5.3 13.1 5.8 17.8-1.1Z"
          fill="#07050a"
          stroke="#d8b74a"
          strokeOpacity="0.65"
          strokeWidth="0.45"
        />
        <circle cx="38.4" cy="55.6" r="0.85" fill="#f6e7ba" />
        <circle cx="61.6" cy="55.6" r="0.85" fill="#f6e7ba" />
        <path
          d="M50 60.5c-1.7 3.2-2.8 5.5-2.8 7.3 0 1.5 1.2 2.5 2.8 2.5s2.8-1 2.8-2.5c0-1.8-1.1-4.1-2.8-7.3Z"
          fill="#c9a227"
          fillOpacity="0.18"
          stroke="#c9a227"
          strokeOpacity="0.55"
          strokeWidth="0.45"
        />
        <path
          d="M38.8 74.2c3.7 4.5 7.6 6.4 11.2 6.4s7.5-1.9 11.2-6.4"
          fill="none"
          stroke={`url(#${gold})`}
          strokeWidth="0.85"
          strokeLinecap="round"
        />
        <path
          d="M42 72.8c2.2 1.4 5.2 2.1 8 2.1s5.8-.7 8-2.1"
          fill="none"
          stroke="#c9a227"
          strokeOpacity="0.28"
          strokeWidth="0.4"
        />

        <path
          d="M64.2 63.8c3.6 5.4 4.7 8.6 2.2 11.3-2.1 2.3-5.7 0-4.8-3.8.6-2.7 1.6-4.6 2.6-7.5Z"
          fill={`url(#${tear})`}
          stroke="#f6e7ba"
          strokeOpacity="0.45"
          strokeWidth="0.35"
        />

        <path
          d="M33 30.8c3.6-1.6 7.4-2.4 11.3-2.7l-1 6.1-6.9 3.8-3.4-7.2Z"
          fill="#08070a"
          fillOpacity="0.36"
          stroke="#c9a227"
          strokeOpacity="0.3"
          strokeWidth="0.4"
        />
        <path
          d="M58 28.4c3.2.3 6.2 1.1 9 2.4l-3.4 7.2-6.6-3.6 1-6Z"
          fill="#08070a"
          fillOpacity="0.36"
          stroke="#c9a227"
          strokeOpacity="0.3"
          strokeWidth="0.4"
        />

        <path
          d="M27.2 82.2c-4.7 3.8-8.6 4.4-11.5 2.1-2.7-2.1-1.4-6.2 2.2-6.9 2.9-.6 5.5.2 9.3 1.5M72.8 82.2c4.7 3.8 8.6 4.4 11.5 2.1 2.7-2.1 1.4-6.2-2.2-6.9-2.9-.6-5.5.2-9.3 1.5"
          fill="none"
          stroke="#c9a227"
          strokeOpacity="0.48"
          strokeWidth="0.55"
          strokeLinecap="round"
        />
      </g>

      <g fill="#c9a227" fillOpacity="0.62">
        <circle cx="21" cy="64" r="0.7" />
        <circle cx="79" cy="64" r="0.7" />
        <circle cx="20" cy="96" r="0.5" />
        <circle cx="80" cy="96" r="0.5" />
      </g>

      <path d="M28 128h44" stroke="#c9a227" strokeOpacity="0.28" strokeWidth="0.4" />
      <text
        x="50"
        y="136.5"
        textAnchor="middle"
        fill="#8b742a"
        fontSize="3.6"
        letterSpacing="1.5"
        fontFamily="Manrope, sans-serif"
        fontWeight="700"
      >
        THE WILD CARD
      </text>
      <path
        d="M50 140.4 51.4 142 50 143.6 48.6 142Z"
        fill="#c9a227"
        fillOpacity="0.75"
      />
    </svg>
  );
}
