import { useState } from 'react';
import { useRouter } from '../app/router';
import { cx } from '../lib/cx';
import { Button } from '../components/ui/Button';
import { Icon, type IconName } from '../components/ui/Icon';
import { PlayingCard } from '../components/cards/PlayingCard';
import { cardById, JOKER } from '../game/cards';
import { RulesDialog } from '../components/rules/RulesDialog';
import { Onboarding } from './onboarding/Onboarding';
import styles from './LandingScreen.module.css';

type OnboardingState = 'idle' | 'showing' | 'completed' | 'skipped';

const PILLARS: Array<{ icon: IconName; title: string; body: string }> = [
  {
    icon: 'lock',
    title: 'Invite only',
    body: 'No public matchmaking. A code opens the room, and the guest list stays yours.',
  },
  {
    icon: 'eyeOff',
    title: 'Hidden hands',
    body: 'Cards stay close. The only thing the table shares is what it chooses to reveal.',
  },
  {
    icon: 'star',
    title: 'One wild card',
    body: 'The Joker cannot be discarded. Shed your last card, and you leave the table.',
  },
];

const QUEEN = cardById('QH');
const NINE = cardById('9D');

// Resolve the first paint synchronously so a first-time guest sees the
// introduction immediately, never a flash of the home page underneath it.
function resolveInitialOnboardingState(): OnboardingState {
  const path = window.location.pathname;
  const isDirectRoomEntry =
    /^\/table\/[a-zA-Z0-9]+$/.test(path) ||
    /^\/lobby\/[a-zA-Z0-9]+$/.test(path) ||
    path === '/create' ||
    path === '/join';

  if (isDirectRoomEntry) return 'completed';

  try {
    const completed = localStorage.getItem('jokers-table-onboarding-completed');
    const skipped = localStorage.getItem('jokers-table-onboarding-skipped');
    if (completed === '1' || skipped === '1') return 'completed';
  } catch {
    // Storage can be unavailable; a new guest should still see the intro.
  }

  return 'showing';
}

export function LandingScreen() {
  const { navigate } = useRouter();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [onboardingState, setOnboardingState] = useState<OnboardingState>(
    resolveInitialOnboardingState,
  );

  // Handler for replay CTA - separate function to avoid brace nesting issues in JSX
  const handleReplay = () => {
    try {
      localStorage.removeItem('jokers-table-onboarding-completed');
      localStorage.removeItem('jokers-table-onboarding-skipped');
    } catch {
      // best effort
    }
    setOnboardingState('showing');
  };

  const handleSkip = () => {
    setOnboardingState('skipped');
    try {
      localStorage.setItem('jokers-table-onboarding-skipped', '1');
    } catch {
      // best effort
    }
    navigate('/', { replace: true });
  };

  const handleFinish = () => {
    setOnboardingState('completed');
    try {
      localStorage.setItem('jokers-table-onboarding-completed', '1');
    } catch {
      // best effort
    }
    navigate('/', { replace: true });
  };

  // Compute the replay CTA button conditionally
  const replayButton = onboardingState !== 'idle' ? (
    <button
      type="button"
      className={styles.replayCta}
      onClick={handleReplay}
      aria-label="Replay the introduction"
    >
      <Icon name="shuffle" size={14} />
      <span>Replay introduction</span>
    </button>
  ) : null;

  if (onboardingState === 'showing') {
    return (
      <div className={styles.landing}>
        <Onboarding onFinish={handleFinish} onSkip={handleSkip} />
      </div>
    );
  }

  return (
    <div className={styles.landing}>
      <section className={styles.hero}>
        <div className={styles.copy}>
          <p className={styles.eyebrow}>
            <span className={styles.rule} aria-hidden="true" />
            After hours · invitation only
          </p>

          <h1 className={styles.title}>
            The last card
            <br />
            <em>you want to hold.</em>
          </h1>

          <p className={styles.lede}>
            A private card salon for four to eight players. Shed your hand, mind the Joker, and
            keep your seat at the table.
          </p>

          <div className={styles.actions}>
            <Button size="lg" iconRight="chevronRight" onClick={() => navigate('/create')}>
              Create a room
            </Button>
            <Button size="lg" variant="secondary" iconLeft="lock" onClick={() => navigate('/join')}>
              Join with a code
            </Button>
            <Button size="lg" variant="secondary" iconLeft="sparkles" onClick={() => navigate('/single-player')}>
              Play Against AI
            </Button>
          </div>

          <dl className={styles.facts}>
            <div>
              <dt>Players</dt>
              <dd>4 - 8</dd>
            </div>
            <div>
              <dt>Deck</dt>
              <dd>53 cards</dd>
            </div>
            <div>
              <dt>An evening</dt>
              <dd>20 – 30 min</dd>
            </div>
          </dl>
        </div>

        <div className={styles.art} aria-hidden="true">
          <span className={styles.halo} />
          <span className={styles.orbit} />
          <span className={styles.orbitInner} />

          <div className={cx(styles.cardSlot, styles.cardLeft)}>
            <PlayingCard card={QUEEN} decorative />
          </div>
          <div className={cx(styles.cardSlot, styles.cardJoker)}>
            <PlayingCard card={JOKER} decorative />
          </div>
          <div className={cx(styles.cardSlot, styles.cardRight)}>
            <PlayingCard card={NINE} decorative />
          </div>

          <div className={styles.ticket}>
            <span className={styles.ticketEyebrow}>House note</span>
            <strong>One Joker. No mercy.</strong>
          </div>
        </div>
      </section>

      <section className={styles.pillars} aria-label="The house rules">
        {PILLARS.map((pillar) => (
          <article key={pillar.title} className={styles.pillar}>
            <span className={styles.pillarIcon} aria-hidden="true">
              <Icon name={pillar.icon} size={18} />
            </span>
            <h2 className={styles.pillarTitle}>{pillar.title}</h2>
            <p className={styles.pillarBody}>{pillar.body}</p>
          </article>
        ))}
      </section>

      <footer className={styles.footer}>
        <p className={styles.previewNote}>
          <span className={styles.previewDot} aria-hidden="true" />
          Frontend preview · mock data only · no game service connected
        </p>
        <div className={styles.footerActions}>
          {replayButton}
          {replayButton ? <span className={styles.footerDivider} aria-hidden="true" /> : null}
          <button type="button" className={styles.footerLink} onClick={() => setRulesOpen(true)}>
            Read the house rules
            <Icon name="chevronRight" size={13} />
          </button>
        </div>
      </footer>

      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}