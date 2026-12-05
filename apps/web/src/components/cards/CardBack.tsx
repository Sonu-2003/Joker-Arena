import { useId } from 'react';
import styles from './CardBack.module.css';

type CardBackProps = {
  className?: string;
};

export function CardBack({ className }: CardBackProps) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const lattice = `lattice-${id}`;
  const glow = `glow-${id}`;
  const base = `base-${id}`;

  return (
    <svg
      viewBox="0 0 100 150"
      preserveAspectRatio="none"
      className={className ? `${styles.back} ${className}` : styles.back}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id={base} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#5a1626" />
          <stop offset="46%" stopColor="#3a0d18" />
          <stop offset="100%" stopColor="#1f0710" />
        </linearGradient>
        <radialGradient id={glow} cx="50%" cy="46%" r="62%">
          <stop offset="0%" stopColor="#c9a227" stopOpacity="0.2" />
          <stop offset="58%" stopColor="#c9a227" stopOpacity="0.04" />
          <stop offset="100%" stopColor="#08070a" stopOpacity="0.24" />
        </radialGradient>
        <pattern id={lattice} width="11" height="11" patternUnits="userSpaceOnUse">
          <path
            d="M0 5.5 5.5 0 11 5.5 5.5 11Z"
            fill="none"
            stroke="#c9a227"
            strokeOpacity="0.18"
            strokeWidth="0.42"
          />
          <circle cx="5.5" cy="5.5" r="0.5" fill="#e8d7a8" fillOpacity="0.24" />
        </pattern>
      </defs>

      <rect width="100" height="150" fill={`url(#${base})`} />
      <rect width="100" height="150" fill={`url(#${lattice})`} opacity="0.72" />
      <rect width="100" height="150" fill={`url(#${glow})`} />

      <rect
        x="3.2"
        y="3.2"
        width="93.6"
        height="143.6"
        rx="3.4"
        fill="none"
        stroke="#c9a227"
        strokeOpacity="0.6"
        strokeWidth="0.55"
      />
      <rect
        x="6.4"
        y="6.4"
        width="87.2"
        height="137.2"
        rx="2.2"
        fill="none"
        stroke="#e8d7a8"
        strokeOpacity="0.2"
        strokeWidth="0.35"
      />

      <g fill="#c9a227" fillOpacity="0.78">
        <path d="M50 8.4 52.2 10.6 50 12.8 47.8 10.6Z" />
        <path d="M50 137.2 52.2 139.4 50 141.6 47.8 139.4Z" />
        <path d="M9.2 74.6 11 76.4 9.2 78.2 7.4 76.4Z" />
        <path d="M90.8 74.6 92.6 76.4 90.8 78.2 89 76.4Z" />
      </g>

      <g transform="translate(50 75)" fill="none" stroke="#e8d7a8">
        <path
          d="M0-21 20 0 0 21-20 0Z"
          stroke="#c9a227"
          strokeOpacity="0.48"
          strokeWidth="0.5"
        />
        <path
          d="M0-15 14.2 0 0 15-14.2 0Z"
          stroke="#e8d7a8"
          strokeOpacity="0.18"
          strokeWidth="0.4"
        />
        <path
          d="M-8.2-4.6c2.4-3.1 6.7-2.8 8.2.6 1.5-3.4 5.8-3.7 8.2-.6-1.8 2.5-5.6 2.9-8.2.8-2.6 2.1-6.4 1.7-8.2-.8Z"
          stroke="#c9a227"
          strokeOpacity="0.82"
          strokeWidth="0.62"
        />
        <path
          d="M-5.4 5.2c3.5 2.6 7.3 2.6 10.8 0"
          stroke="#c9a227"
          strokeOpacity="0.66"
          strokeWidth="0.55"
        />
        <circle cx="0" cy="-9.5" r="0.9" fill="#e8d7a8" stroke="none" />
      </g>
    </svg>
  );
}
