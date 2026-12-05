import { Link } from '../../app/router';
import { cx } from '../../lib/cx';
import styles from './Brand.module.css';

type BrandProps = {
  compact?: boolean;
  className?: string;
};

export function Brand({ compact = false, className }: BrandProps) {
  return (
    <Link to="/" className={cx(styles.brand, compact && styles.compact, className)} aria-label="Joker's Table home">
      <span className={styles.mark} aria-hidden="true">
        <svg viewBox="0 0 40 40" fill="none">
          <defs>
            <linearGradient id="brand-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#e8d7a8" />
              <stop offset="52%" stopColor="#c9a227" />
              <stop offset="100%" stopColor="#8b742a" />
            </linearGradient>
            <linearGradient id="brand-wine" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#5a1626" />
              <stop offset="100%" stopColor="#190509" />
            </linearGradient>
          </defs>
          <path d="M20 1.8 38.2 20 20 38.2 1.8 20Z" fill="url(#brand-wine)" stroke="url(#brand-gold)" strokeWidth="1" />
          <path d="M20 5.6 34.4 20 20 34.4 5.6 20Z" fill="none" stroke="#c9a227" strokeOpacity="0.42" strokeWidth="0.5" />
          <path
            d="M11.6 16.6c2.6-3.2 6.2-2.9 8.4.4 2.2-3.3 5.8-3.6 8.4-.4-2 2.7-5.7 3.1-8.4.9-2.7 2.2-6.4 1.8-8.4-.9Z"
            stroke="url(#brand-gold)"
            strokeWidth="0.9"
            fill="none"
          />
          <path d="M15.4 25.2c3 2.2 6.2 2.2 9.2 0" stroke="#e8d7a8" strokeOpacity="0.72" strokeWidth="0.8" strokeLinecap="round" />
          <circle cx="20" cy="8.2" r="0.75" fill="#e8d7a8" />
        </svg>
      </span>
      <span className={styles.word}>
        <span className={styles.wordMain}>Joker's Table</span>
        {!compact ? <span className={styles.wordSub}>A private card salon</span> : null}
      </span>
    </Link>
  );
}
