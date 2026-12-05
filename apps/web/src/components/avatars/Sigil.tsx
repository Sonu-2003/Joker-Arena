import { useId } from 'react';
import { hashSeed, playerInitial } from '../../lib/table';
import { cx } from '../../lib/cx';
import styles from './Sigil.module.css';

type SigilProps = {
  seed: string;
  name: string;
  className?: string;
};

type Palette = {
  top: string;
  bottom: string;
  ink: string;
  line: string;
};

const PALETTES: Palette[] = [
  { top: '#5a1626', bottom: '#210710', ink: '#e8d7a8', line: '#c9a227' },
  { top: '#302733', bottom: '#121016', ink: '#e8d7a8', line: '#a9861c' },
  { top: '#3d0f1c', bottom: '#0f040a', ink: '#f4eee2', line: '#d8b74a' },
  { top: '#2a1a22', bottom: '#150a10', ink: '#d8cdbb', line: '#c9a227' },
];

const SHAPES = [
  'M50 7 86 19V48C86 70 70 84 50 93 30 84 14 70 14 48V19Z',
  'M50 5 92 28V72L50 95 8 72V28Z',
  'M16 92V48C16 27 31 12 50 12s34 15 34 36v44Z',
  'M50 5 95 50 50 95 5 50Z',
  'M50 6a44 44 0 1 1 0 88 44 44 0 0 1 0-88Z',
];

const PATTERNS = ['chevron', 'rays', 'lattice', 'wave', 'cross'] as const;

export function Sigil({ seed, name, className }: SigilProps) {
  const rawId = useId();
  const id = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const hash = hashSeed(seed || name);
  const palette = PALETTES[hash % PALETTES.length] ?? PALETTES[0];
  const shape = SHAPES[(hash >>> 3) % SHAPES.length] ?? SHAPES[0];
  const pattern = PATTERNS[(hash >>> 7) % PATTERNS.length] ?? 'chevron';
  const gradientId = `sigil-grad-${id}`;
  const clipId = `sigil-clip-${id}`;
  const patternId = `sigil-pattern-${id}`;
  const initial = playerInitial(name);

  if (!palette) return null;

  return (
    <svg viewBox="0 0 100 100" className={cx(styles.sigil, className)} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={palette.top} />
          <stop offset="100%" stopColor={palette.bottom} />
        </linearGradient>
        <clipPath id={clipId}>
          <path d={shape} />
        </clipPath>
        <pattern id={patternId} width="12" height="12" patternUnits="userSpaceOnUse">
          <path
            d="M0 6 6 0 12 6 6 12Z"
            fill="none"
            stroke={palette.line}
            strokeOpacity="0.22"
            strokeWidth="0.5"
          />
        </pattern>
      </defs>

      <path d={shape} fill={`url(#${gradientId})`} />
      <g clipPath={`url(#${clipId})`}>
        <rect width="100" height="100" fill={`url(#${patternId})`} opacity="0.55" />
        {pattern === 'chevron' && (
          <g fill="none" stroke={palette.line} strokeOpacity="0.26" strokeWidth="0.7">
            <path d="M6 72 50 44 94 72" />
            <path d="M6 82 50 54 94 82" />
          </g>
        )}
        {pattern === 'rays' && (
          <g stroke={palette.line} strokeOpacity="0.2" strokeWidth="0.6">
            {Array.from({ length: 12 }, (_, index) => {
              const angle = (index / 12) * Math.PI * 2;
              return (
                <path
                  key={index}
                  d={`M50 50 ${50 + Math.cos(angle) * 60} ${50 + Math.sin(angle) * 60}`}
                />
              );
            })}
          </g>
        )}
        {pattern === 'wave' && (
          <g fill="none" stroke={palette.line} strokeOpacity="0.24" strokeWidth="0.7">
            <path d="M-4 70c14-12 28-12 42 0s28 12 42 0 28-12 42 0" />
            <path d="M-4 80c14-12 28-12 42 0s28 12 42 0 28-12 42 0" />
            <path d="M-4 60c14-12 28-12 42 0s28 12 42 0 28-12 42 0" />
          </g>
        )}
        {pattern === 'cross' && (
          <g stroke={palette.line} strokeOpacity="0.2" strokeWidth="0.7">
            <path d="M50 8v84M8 50h84" />
            <path d="M20 20 80 80M80 20 20 80" strokeOpacity="0.12" />
          </g>
        )}
        <circle cx="50" cy="50" r="32" fill="none" stroke={palette.line} strokeOpacity="0.28" strokeWidth="0.7" />
      </g>

      <path d={shape} fill="none" stroke={palette.line} strokeOpacity="0.78" strokeWidth="1.1" />
      <path d={shape} fill="none" stroke={palette.ink} strokeOpacity="0.16" strokeWidth="0.35" />

      <text
        x="50"
        y="51"
        textAnchor="middle"
        dominantBaseline="central"
        fill={palette.ink}
        fontFamily="Cormorant Garamond Variable, Cormorant Garamond, Georgia, serif"
        fontWeight="600"
        fontSize="36"
      >
        {initial}
      </text>

      <path
        d="M50 80 52.6 82.6 50 85.2 47.4 82.6Z"
        fill={palette.line}
        fillOpacity="0.8"
      />
    </svg>
  );
}
