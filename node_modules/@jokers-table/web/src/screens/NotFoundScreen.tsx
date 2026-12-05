import { Link, useRouter } from '../app/router';
import { JOKER } from '../game/cards';
import { PlayingCard } from '../components/cards/PlayingCard';
import { Button } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import styles from './NotFoundScreen.module.css';

export function NotFoundScreen() {
  const { navigate } = useRouter();

  return (
    <div className={styles.wrap}>
      <p className={styles.eyebrow}>Nothing behind this door</p>
      <h1 className={styles.title}>This table has closed.</h1>
      <p className={styles.body}>
        The address you followed does not match a room in this preview. The cards have been
        collected, and the lamps are low.
      </p>

      <div className={styles.card} aria-hidden="true">
        <PlayingCard card={JOKER} decorative />
      </div>

      <div className={styles.actions}>
        <Button size="lg" iconLeft="arrowLeft" onClick={() => navigate('/')}>
          Return to the salon
        </Button>
        <Link to="/join" className={styles.secondaryLink}>
          Try a room code
          <Icon name="chevronRight" size={13} />
        </Link>
      </div>
    </div>
  );
}
