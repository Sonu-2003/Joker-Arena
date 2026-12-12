import { useState, useEffect } from 'react';
import { useRouter } from '../app/router';
import { Icon } from '../components/ui/Icon';
import styles from './HowToPlay.module.css';

type OnboardingSection = 1 | 2 | 3 | 4 | 5;

const sectionTitles: Record<OnboardingSection, string> = {
  1: 'Welcome to Joker\'s Table',
  2: 'The Joker & Survival',
  3: 'Understanding Your Turn',
  4: 'Special Abilities, Claims & Negotiation',
  5: 'Final Showdown & Victory',
};

const sectionBodies: Record<OnboardingSection, string> = {
  1: 'Multiplayer psychological card-survival game. 4–8 players sit at a private table. The deck contains 52 standard cards and one Joker. Each player is dealt five starting cards. Primary objective: become the last surviving player holding the Joker.',
  2: 'Drawing the Joker from the deck establishes custody. Stealing the Joker from another player\'s hand eliminates the previous holder. The Joker-holder receives zero-card elimination protection. Ordinary card removal and elimination occur when a player\'s hand is reduced to zero cards without the Joker. Public card counts are visible at the table; private hands remain hidden from opponents. Spectators may watch the table but see only public information.',
  3: 'Pre-draw optional actions: before drawing, you may declare a claim or propose an exchange if you have sufficient Influence. Mandatory draw: draw the top card from the deck, or if the deck is exhausted, draw from an opponent\'s hand. Resolution: after the draw, the turn enters a resolution sequence where claims are judged, negotiations execute, and abilities are activated. Claim judgement: a claim is revealed and evaluated. A truthful claim restores 1 Resolve; a false claim costs 1 Influence. Challengers also pay 1 Influence. Turn end: once all resolutions are complete, the turn passes to the next player clockwise. When the deck is exhausted, players draw from an active opponent\'s hand — the target chooses which card to give up.',
  4: 'Four court cards each have a distinct ability. Each costs Influence to use. ACE (1 Resolve): after-match special action — can cancel a pending match after cards are revealed. KING (2 Resolve): redirects a deck draw — if you have at least 2 Resolve, you may redirect the drawn card to an opponent\'s hand instead of keeping it. QUEEN (1 Resolve): protects a discard option — if you have at least 1 Resolve, one discard choice from your hand is protected and stays in your hand this turn. JACK (1 Resolve): keeps the draw and skips discard — if you have at least 1 Resolve, after drawing you may keep the card and skip the mandatory discard phase entirely. Resolve starts at 0 and caps at 3. Influence starts at 0 and caps at 5. Claims cost 1 Influence. Successful claims restore Resolve. A claim is judged as True or False. Truth restores 1 Resolve; false costs 1 Influence from the claimant. Challengers who correctly challenge also cause the claimant to pay 1 Influence. Negotiation: one Influence cost to propose. Strict one-for-one card exchange. Private proposal — terms are hidden from other players. Accept or decline. Consent is recorded before execution. The swap executes after claim judgement. The Joker cannot be exchanged. Reserved cards cannot be used elsewhere. No refund on decline or cancellation.',
  5: 'The game reaches two remaining contenders when all other players are eliminated. Both finalists secretly select one card from their hand to use as their showdown choice. Simultaneous reveal after both submissions — neither choice is revealed until both finalists have submitted. Rank comparison: the higher-ranked card wins (A > K > Q > J > 10 > ... > 2). Suits are irrelevant. Joker-holder advantage: if the Joker holder wins the showdown, they take the table. If the non-Joker holder wins, the Joker holder is eliminated instead. Tie/DRAW outcome: according to the implemented contract, ties go to the Joker holder. If neither finalist holds the Joker, the showdown result defaults to a draw. Forfeit: a contestant may forfeit before the showdown, which removes them from the final round. Game-over result: the winner is the last player holding the Joker, or the table ends in a draw if no one can claim victory.',
};

export default function HowToPlayScreen({ onFinish, onSkip }: {
  onFinish: () => void;
  onSkip: () => void;
}) {
  const { navigate } = useRouter();
  const [currentSection, setCurrentSection] = useState<OnboardingSection>(1);

  useEffect(() => {
    try {
      const completed = localStorage.getItem('jokers-table-onboarding-completed');
      if (completed === '1') {
        onFinish();
      }
    } catch {
      // best effort
    }
  }, [onFinish, navigate]);

  const skipIntro = () => {
    onSkip();
    navigate('/', { replace: true });
  };

  const goPrevious = () => {
    setCurrentSection(prev => Math.max(1, prev - 1) as OnboardingSection);
  };

  const goNext = () => {
    setCurrentSection(prev => Math.min(5, prev + 1) as OnboardingSection);
  };

  const finishOnboarding = () => {
    try {
      localStorage.setItem('jokers-table-onboarding-completed', '1');
    } catch {
      // best effort
    }
    onFinish();
  };

  return (
    <div className={styles.howToPlayRoot} aria-label="How to Play onboarding">
      <div className={styles.progressBar}>
        <div className={styles.progressFilled} style={{ width: `${(currentSection / 5) * 100}%` }} />
        <span className={styles.progressText}>Section {currentSection} of 5</span>
      </div>

      <header className={styles.onboardingHeader}>
        <h1 className={styles.onboardingTitle}>How to Play</h1>
        <p className={styles.onboardingSubtitle}>Joker's Table · After hours</p>
      </header>

      <main className={styles.onboardingMain}>
        <section className={styles.onboardingSection}>
          <h2 className={styles.sectionTitle}>{sectionTitles[currentSection]}</h2>
          <p className={styles.sectionBody}>{sectionBodies[currentSection]}</p>
        </section>

        <div className={styles.navigation}>
          {currentSection > 1 && (
            <button
              className={styles.navButton}
              onClick={goPrevious}
              aria-label="Previous section"
            >
              <Icon name="arrowLeft" size={18} />
              <span>Previous</span>
            </button>
          )}

          {currentSection < 5 ? (
            <button
              className={styles.navButton}
              onClick={goNext}
              aria-label="Next section"
            >
              <span>Next</span>
              <Icon name="chevronRight" size={18} />
            </button>
          ) : (
            <button
              className={styles.primaryButton}
              onClick={finishOnboarding}
              aria-label="Enter the table"
            >
              <span>Enter the Table</span>
              <Icon name="chevronRight" size={18} />
            </button>
          )}

          {currentSection === 1 && (
            <button
              className={styles.secondaryButton}
              onClick={skipIntro}
              aria-label="Skip intro"
            >
              <Icon name="chevronRight" size={18} />
              <span>Skip Intro</span>
            </button>
          )}
        </div>
      </main>
    </div>
  );
}