import type { SeatStatus } from '../../data/mockTable';
import { cx } from '../../lib/cx';
import styles from './PlayerStatus.module.css';

const LABEL: Record<SeatStatus, string> = {
  active: 'In play',
  eliminated: 'Out',
  offline: 'Offline',
  ready: 'Ready',
  waiting: 'Waiting',
};

type PlayerStatusProps = {
  status: SeatStatus;
  className?: string | undefined;
};

export function PlayerStatusPill({ status, className }: PlayerStatusProps) {
  return (
    <span className={cx(styles.pill, styles[status], className)}>
      <span className={styles.dot} aria-hidden="true" />
      {LABEL[status]}
    </span>
  );
}
