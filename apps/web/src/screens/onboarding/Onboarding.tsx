import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { PlayingCard } from '../../components/cards/PlayingCard';
import { CardBack } from '../../components/cards/CardBack';
import { cardById, JOKER } from '../../game/cards';
import { useAppReducedMotion, useSettings } from '../../state/settings';
import { cx } from '../../lib/cx';
import styles from './Onboarding.module.css';

const SCENE_COUNT = 6;

const CHAPTERS = [
  { key: 'invitation', label: 'The Invitation' },
  { key: 'joker', label: 'The Joker' },
  { key: 'loop', label: 'The Loop' },
  { key: 'survival', label: 'Survival' },
  { key: 'court', label: 'The Court' },
  { key: 'showdown', label: 'The Showdown' },
] as const;

const QUEEN_HEARTS = cardById('QH');
const NINE_DIAMONDS = cardById('9D');
const NINE_HEARTS = cardById('9H');
const NINE_CLUBS = cardById('9C');
const SEVEN_HEARTS = cardById('7H');
const SEVEN_DIAMONDS = cardById('7D');
const FIVE_CLUBS = cardById('5C');
const KING_SPADES = cardById('KS');
const ACE_SPADES = cardById('AS');
const QUEEN_SPADES = cardById('QS');
const JACK_CLUBS = cardById('JC');

type Mote = {
  left: number;
  top: number;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
};

function makeMotes(count: number): Mote[] {
  let value = 0x4a4f4b;
  const next = () => {
    value = (value * 1664525 + 1013904223) % 4294967296;
    return value / 4294967296;
  };

  return Array.from({ length: count }, () => ({
    left: next() * 100,
    top: next() * 100,
    size: 1.2 + next() * 2.4,
    duration: 16 + next() * 18,
    delay: next() * -30,
    opacity: 0.1 + next() * 0.26,
  }));
}

const MOTES = makeMotes(18);

function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>(
      'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => element.getAttribute('aria-hidden') !== 'true');
}

type OnboardingProps = {
  onFinish: () => void;
  onSkip: () => void;
};

export function Onboarding({ onFinish, onSkip }: OnboardingProps) {
  const reduced = useAppReducedMotion();
  const { settings } = useSettings();
  const [scene, setScene] = useState(1);
  const [direction, setDirection] = useState(1);
  const [revealedScene, setRevealedScene] = useState<number | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const goTo = useCallback(
    (next: number) => {
      const target = Math.max(1, Math.min(SCENE_COUNT, next));
      setDirection(target >= scene ? 1 : -1);
      setScene(target);
    },
    [scene],
  );

  const advance = useCallback(() => {
    goTo(scene + 1);
  }, [goTo, scene]);

  const retreat = useCallback(() => {
    goTo(scene - 1);
  }, [goTo, scene]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    const timer = window.setTimeout(() => {
      stageRef.current?.focus({ preventScroll: true });
    }, reduced ? 0 : 80);
    return () => window.clearTimeout(timer);
  }, [scene, reduced]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        advance();
        return;
      }
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        retreat();
        return;
      }
      if (event.key === 'Home') {
        event.preventDefault();
        goTo(1);
        return;
      }
      if (event.key === 'End') {
        event.preventDefault();
        goTo(SCENE_COUNT);
        return;
      }
      if (event.key !== 'Tab') return;

      const items = getFocusable(root);
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;

      if (!first || !last) {
        event.preventDefault();
        return;
      }

      if (!(active instanceof HTMLElement) || !root.contains(active)) {
        event.preventDefault();
        first.focus();
        return;
      }

      if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && active === first) {
        event.preventDefault();
        last.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [advance, goTo, retreat]);

  const chapter = CHAPTERS[scene - 1];

  const sceneVariants = {
    enter: (dir: number) =>
      reduced ? { opacity: 0 } : { opacity: 0, x: dir * 38 },
    center: { opacity: 1, x: 0 },
    exit: (dir: number) =>
      reduced ? { opacity: 0 } : { opacity: 0, x: dir * -24 },
  };

  return createPortal(
    <div
      ref={rootRef}
      className={cx(styles.root, reduced && styles.reduced)}
      role="dialog"
      aria-modal="true"
      aria-label="Joker's Table introduction"
    >
      <span className={styles.spotlight} aria-hidden="true" />
      <span className={styles.beam} aria-hidden="true" />
      <span className={styles.frame} aria-hidden="true" />
      <span className={styles.vignette} aria-hidden="true" />
      {settings.particles ? (
        <div className={styles.motes} aria-hidden="true">
          {MOTES.map((mote, index) => (
            <span
              key={index}
              className={styles.mote}
              style={{
                left: `${mote.left}%`,
                top: `${mote.top}%`,
                width: `${mote.size}px`,
                height: `${mote.size}px`,
                opacity: mote.opacity,
                animationDuration: `${mote.duration}s`,
                animationDelay: `${mote.delay}s`,
              }}
            />
          ))}
        </div>
      ) : null}

      <header className={styles.chrome}>
        <div className={styles.chromeInner}>
          <div className={styles.brand}>
            <span className={styles.seal} aria-hidden="true">
              J
            </span>
            <span className={styles.brandText}>
              Joker's Table
              <small>Private salon</small>
            </span>
          </div>

          <div className={styles.chapterReadout} aria-live="polite">
            <span className={styles.chapterIndex}>
              {String(scene).padStart(2, '0')} / {String(SCENE_COUNT).padStart(2, '0')}
            </span>
            <span className={styles.chapterName}>{chapter?.label ?? ''}</span>
          </div>

          {scene > 1 ? (
            <button type="button" className={styles.skipButton} onClick={onSkip}>
              Skip introduction
              <Icon name="close" size={13} />
            </button>
          ) : (
            <span className={styles.skipPlaceholder} aria-hidden="true" />
          )}
        </div>

        <nav className={styles.progress} aria-label="Introduction chapters">
          {CHAPTERS.map((item, index) => {
            const number = index + 1;
            return (
              <button
                key={item.key}
                type="button"
                className={cx(
                  styles.progressStep,
                  scene === number && styles.progressCurrent,
                  scene > number && styles.progressDone,
                )}
                onClick={() => goTo(number)}
                aria-label={`Chapter ${number}: ${item.label}`}
                aria-current={scene === number ? 'step' : undefined}
              >
                <span className={styles.progressLine} aria-hidden="true" />
                <span className={styles.progressNum}>{String(number).padStart(2, '0')}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <div ref={scrollRef} className={styles.stageScroll}>
        <AnimatePresence mode="wait" initial={false} custom={direction}>
          <motion.div
            key={scene}
            ref={stageRef}
            className={cx(styles.stage, scene === 1 && styles.stageInvitation)}
            custom={direction}
            variants={sceneVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={{ duration: reduced ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
            tabIndex={-1}
            onAnimationComplete={() => {
              if (revealedScene !== scene) setRevealedScene(scene);
            }}
          >
            {scene === 1 ? (
              <InvitationScene onEnter={() => goTo(2)} onSkip={onSkip} />
            ) : null}

            {scene === 2 ? (
              <div className={styles.sceneGrid}>
                <SceneCopy
                  eyebrow="Chapter II — The Joker"
                  title="The one card that keeps you seated."
                  lead="The Joker is the only card that guarantees survival. It cannot be discarded, and it cannot be taken without consequence."
                  points={[
                    'It stays in the hand that holds it.',
                    'The holder is immune to zero-card elimination.',
                    'If another player draws it from your hand, you are eliminated.',
                  ]}
                />
                <JokerDemo />
              </div>
            ) : null}

            {scene === 3 ? (
              <div className={styles.sceneGrid}>
                <SceneCopy
                  eyebrow="Chapter III — The Loop"
                  title="Every turn follows the same rhythm."
                  lead="Draw. Match or discard. Resolve. Pass the turn. The table breathes in four beats."
                  points={[
                    'Draw from the deck. When it is empty, draw blindly from an active opponent.',
                    'Match a rank to discard the pair. With no match, discard one non-Joker card.',
                    'Claims are judged, exchanges execute, then play passes clockwise.',
                  ]}
                />
                <LoopDemo reduced={reduced} />
              </div>
            ) : null}

            {scene === 4 ? (
              <div className={styles.sceneGrid}>
                <SceneCopy
                  eyebrow="Chapter IV — Survival"
                  title="Two ways to leave the table."
                  lead="Run out of cards, and you are out. Lose the Joker from your hand, and you are out faster: the theft itself eliminates you."
                  points={[
                    'Zero cards is ordinary elimination.',
                    'A Joker taken from your hand eliminates the previous holder.',
                    'The last active player wins while holding the Joker; if it cannot be recovered, the table draws.',
                  ]}
                />
                <SurvivalDemo />
              </div>
            ) : null}

            {scene === 5 ? (
              <>
                <div className={cx(styles.sceneGrid, styles.sceneGridTop)}>
                  <SceneCopy
                    eyebrow="Chapter V — The Court"
                    title="Four cards. Two currencies."
                    lead="Court cards spend Resolve. Claims and negotiation spend Influence. Neither changes the mandatory draw."
                    points={[
                      'Resolve starts at 2 and caps at 2.',
                      'Influence starts at 3 and caps at 3.',
                      'A claim, a challenge, or a negotiation each cost 1 Influence.',
                    ]}
                  />
                  <ActionsDemo reduced={reduced} />
                </div>
                <SocialRules />
              </>
            ) : null}

            {scene === 6 ? (
              <>
                <div className={cx(styles.sceneGrid, styles.sceneGridTop)}>
                  <SceneCopy
                    eyebrow="Chapter VI — The Final Showdown"
                    title="Two remain. One choice each."
                    lead="Each contender secretly submits one card from their hand. Neither choice is revealed until both are in. Then the table sees everything."
                    points={[
                      'The table compares rank; suits do not matter.',
                      'The Joker beats any standard card.',
                      'Equivalent ranks go to the Joker holder. Without a Joker holder, an equal-rank showdown is a draw.',
                      'No card is lost and no Resolve is spent.',
                    ]}
                  />
                  <ShowdownDemo reduced={reduced} />
                </div>
                <p className={styles.finalQuote}>“One table. One Joker. One survivor.”</p>
              </>
            ) : null}
          </motion.div>
        </AnimatePresence>
      </div>

      {scene > 1 ? (
        <footer className={styles.footerNav}>
          <Button variant="secondary" size="md" iconLeft="arrowLeft" onClick={retreat}>
            Back
          </Button>
          <p className={styles.keyHint} aria-hidden="true">
            <kbd>←</kbd>
            <kbd>→</kbd>
            to move
          </p>
          <Button
            size="md"
            iconRight="chevronRight"
            onClick={scene === SCENE_COUNT ? onFinish : advance}
          >
            {scene === SCENE_COUNT ? 'Enter the game' : 'Continue'}
          </Button>
        </footer>
      ) : null}
    </div>,
    document.body,
  );
}

function InvitationScene({ onEnter, onSkip }: { onEnter: () => void; onSkip: () => void }) {
  return (
    <div className={styles.invitation}>
      <div className={styles.heroCards} aria-hidden="true">
        <div className={cx(styles.heroCard, styles.heroCardLeft)}>
          <PlayingCard card={QUEEN_HEARTS} decorative />
        </div>
        <div className={cx(styles.heroCard, styles.heroCardCenter)}>
          <PlayingCard card={JOKER} decorative />
        </div>
        <div className={cx(styles.heroCard, styles.heroCardRight)}>
          <PlayingCard card={NINE_DIAMONDS} decorative />
        </div>
      </div>

      <p className={styles.invitationEyebrow}>
        <span className={styles.eyebrowRule} aria-hidden="true" />
        A private card salon
      </p>

      <h1 className={styles.invitationTitle}>
        <span>Joker's</span>
        <span className={styles.invitationTitleSecond}>Table</span>
      </h1>

      <p className={styles.invitationQuote}>
        “Everyone has a hand. Only one holds salvation.”
      </p>

      <div className={styles.invitationActions}>
        <Button
          size="lg"
          className={styles.heroCta}
          iconRight="chevronRight"
          onClick={onEnter}
        >
          Enter the table
        </Button>
        <button type="button" className={styles.skipHero} onClick={onSkip}>
          Skip introduction
        </button>
      </div>

      <p className={styles.invitationMeta}>4 – 8 players · 53 cards · one Joker</p>
    </div>
  );
}

type SceneCopyProps = {
  eyebrow: string;
  title: string;
  lead: string;
  points: string[];
};

function SceneCopy({ eyebrow, title, lead, points }: SceneCopyProps) {
  return (
    <div className={styles.sceneCopy}>
      <p className={styles.sceneEyebrow}>{eyebrow}</p>
      <h2 className={styles.sceneTitle}>{title}</h2>
      <p className={styles.lead}>{lead}</p>
      <ul className={styles.points}>
        {points.map((point) => (
          <li key={point} className={styles.point}>
            <span className={styles.bullet} aria-hidden="true" />
            <span>{point}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function JokerDemo() {
  return (
    <div className={styles.demoSurface}>
      <div className={styles.demoTopline}>
        <span>Your hand</span>
        <span className={styles.demoTag}>Joker custody</span>
      </div>

      <div className={styles.jokerHand}>
        <div className={styles.demoCardSlot}>
          <PlayingCard card={NINE_HEARTS} decorative />
        </div>
        <div className={styles.demoCardSlot}>
          <PlayingCard card={SEVEN_HEARTS} decorative />
        </div>
        <div className={cx(styles.demoCardSlot, styles.jokerSlot)}>
          <PlayingCard card={JOKER} decorative />
          <span className={styles.jokerAura} aria-hidden="true" />
        </div>
      </div>

      <div className={styles.blockedDiscard}>
        <span className={styles.discardTray} aria-hidden="true">
          <CardBack />
        </span>
        <span className={styles.blockedCopy}>
          <Icon name="lock" size={15} />
          Cannot be discarded
        </span>
      </div>

      <div className={styles.theftDiagram}>
        <div className={cx(styles.miniSeat, styles.miniSeatFallen)}>
          <span className={styles.miniSeatName}>Mara</span>
          <span className={styles.miniSeatState}>Joker holder</span>
          <div className={styles.miniSeatJoker} aria-hidden="true">
            <PlayingCard card={JOKER} decorative />
          </div>
          <span className={styles.eliminatedStamp}>Eliminated</span>
        </div>
        <div className={styles.theftPath} aria-hidden="true">
          <span />
          <Icon name="chevronRight" size={14} />
        </div>
        <div className={styles.miniSeat}>
          <span className={styles.miniSeatName}>Cass</span>
          <span className={styles.miniSeatState}>Draws from the hand</span>
          <span className={styles.miniSeatResult}>New holder</span>
        </div>
      </div>
    </div>
  );
}

const LOOP_STEPS = [
  { label: 'Draw', index: 0 },
  { label: 'Match or discard', index: 1 },
  { label: 'Resolve', index: 2 },
  { label: 'Next player', index: 3 },
] as const;

function LoopDemo({ reduced }: { reduced: boolean }) {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (reduced) return;
    const timer = window.setInterval(() => {
      setStep((current) => (current + 1) % LOOP_STEPS.length);
    }, 2800);
    return () => window.clearInterval(timer);
  }, [reduced]);

  return (
    <div className={styles.loopPanel}>
      <div className={styles.loopStage}>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={step}
            className={styles.loopVisual}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
            transition={{ duration: reduced ? 0 : 0.26, ease: [0.22, 1, 0.36, 1] }}
          >
            {step === 0 ? <LoopDrawVisual /> : null}
            {step === 1 ? <LoopChoiceVisual /> : null}
            {step === 2 ? <LoopResolveVisual /> : null}
            {step === 3 ? <LoopPassVisual /> : null}
          </motion.div>
        </AnimatePresence>
      </div>

      <div className={styles.loopSteps} role="group" aria-label="Turn sequence">
        {LOOP_STEPS.map((item) => (
          <button
            key={item.label}
            type="button"
            className={cx(styles.loopStep, step === item.index && styles.loopStepActive)}
            aria-pressed={step === item.index}
            onClick={() => setStep(item.index)}
          >
            <span className={styles.loopStepNum}>{item.index + 1}</span>
            {item.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function LoopDrawVisual() {
  return (
    <>
      <div className={styles.loopDrawRow}>
        <div className={styles.deckPile} aria-hidden="true">
          <span className={styles.deckCardBack}>
            <CardBack />
          </span>
          <span className={cx(styles.deckCardBack, styles.deckCardBackTwo)}>
            <CardBack />
          </span>
          <span className={cx(styles.deckCardBack, styles.deckCardBackThree)}>
            <CardBack />
          </span>
        </div>
        <span className={styles.motionArrow} aria-hidden="true">
          <Icon name="chevronRight" size={18} />
        </span>
        <div className={styles.drawnCard}>
          <PlayingCard card={SEVEN_DIAMONDS} decorative />
        </div>
        <div className={styles.loopHand} aria-hidden="true">
          <PlayingCard card={NINE_HEARTS} decorative />
          <PlayingCard card={FIVE_CLUBS} decorative />
          <PlayingCard card={KING_SPADES} decorative />
        </div>
      </div>
      <p className={styles.demoCaption}>
        Draw from the deck. If it is empty, draw blindly from an active opponent's hand.
      </p>
      <span className={styles.emptyDeckNote}>
        <span className={styles.miniBack} aria-hidden="true">
          <CardBack />
        </span>
        <span className={styles.miniBack} aria-hidden="true">
          <CardBack />
        </span>
        Empty deck: hand draw
      </span>
    </>
  );
}

function LoopChoiceVisual() {
  return (
    <>
      <div className={styles.loopCases}>
        <div className={styles.loopCase}>
          <div className={styles.pairRow} aria-hidden="true">
            <span className={styles.loopCard}>
              <PlayingCard card={SEVEN_HEARTS} decorative />
            </span>
            <span className={styles.loopCard}>
              <PlayingCard card={SEVEN_DIAMONDS} decorative />
            </span>
          </div>
          <strong>Match a rank</strong>
          <span>Discard the pair.</span>
        </div>
        <div className={styles.loopCase}>
          <div className={styles.pairRow} aria-hidden="true">
            <span className={styles.loopCard}>
              <PlayingCard card={NINE_CLUBS} decorative />
            </span>
            <span className={cx(styles.loopCard, styles.discardGhost)}>
              <CardBack />
            </span>
          </div>
          <strong>No match</strong>
          <span>Discard one card. Keep the other.</span>
        </div>
      </div>
      <p className={styles.demoCaption}>
        The Joker never takes part in a match and never enters the discard pile.
      </p>
    </>
  );
}

function LoopResolveVisual() {
  return (
    <>
      <div className={styles.resolveList}>
        <span className={styles.resolveItem}>
          <Icon name="check" size={18} />
          Claim judged
        </span>
        <span className={styles.resolveItem}>
          <Icon name="shuffle" size={18} />
          Agreed exchange executed
        </span>
        <span className={styles.resolveItem}>
          <Icon name="crown" size={18} />
          Victory checked
        </span>
      </div>
      <p className={styles.demoCaption}>
        Abilities resolve before the claim is judged. The turn closes only after every
        resolution is complete.
      </p>
    </>
  );
}

function LoopPassVisual() {
  const seats = ['Mara', 'Cass', 'Theo', 'Ines'];
  return (
    <>
      <div className={styles.seatRing}>
        {seats.map((name, index) => (
          <span
            key={name}
            className={cx(styles.seatChip, index === 1 && styles.seatChipActive)}
          >
            {name}
          </span>
        ))}
      </div>
      <p className={styles.demoCaption}>
        Resolution is complete. The turn passes clockwise to the next active player.
      </p>
    </>
  );
}

function SurvivalDemo() {
  return (
    <div className={styles.demoStack}>
      <div className={styles.demoSurface}>
        <div className={styles.survivalGrid}>
          <div className={cx(styles.elimPanel, styles.elimOrdinary)}>
            <span className={styles.elimLabel}>Ordinary elimination</span>
            <div className={styles.elimCards}>
              <span className={styles.elimCard} aria-hidden="true">
                <PlayingCard card={NINE_CLUBS} decorative />
              </span>
              <span className={styles.elimArrow} aria-hidden="true">
                <Icon name="arrowLeft" size={15} />
              </span>
              <span className={styles.eliminatedSeat}>
                <Icon name="users" size={18} />
                0 cards
              </span>
            </div>
            <strong>Zero cards</strong>
            <p>Your last card leaves your hand. You leave the table.</p>
          </div>

          <div className={cx(styles.elimPanel, styles.elimJoker)}>
            <span className={styles.elimLabel}>Joker theft</span>
            <div className={styles.elimCards}>
              <span className={styles.elimJokerCard} aria-hidden="true">
                <PlayingCard card={JOKER} decorative />
              </span>
              <span className={styles.theftSlash} aria-hidden="true">
                <Icon name="chevronRight" size={15} />
              </span>
              <span className={styles.eliminatedSeat}>
                <Icon name="close" size={18} />
                Holder out
              </span>
            </div>
            <strong>Joker taken</strong>
            <p>The theft itself eliminates the previous holder.</p>
          </div>
        </div>
      </div>
      <p className={styles.demoCaption}>
        The last active player wins only while holding the Joker. If the Joker is still in the
        deck, it passes to them. If it cannot be recovered, the table ends in a draw.
      </p>
    </div>
  );
}

const ABILITIES = [
  {
    id: 'ACE',
    card: ACE_SPADES,
    name: 'Ace',
    cost: 1,
    body: 'Cancel a pending rank match after the draw. The turn still resolves through a discard.',
  },
  {
    id: 'KING',
    card: KING_SPADES,
    name: 'King',
    cost: 2,
    body: "Draw blindly from an opponent's hand instead of the deck.",
  },
  {
    id: 'QUEEN',
    card: QUEEN_SPADES,
    name: 'Queen',
    cost: 1,
    body: 'Protect one of your discard options. You must still discard another card.',
  },
  {
    id: 'JACK',
    card: JACK_CLUBS,
    name: 'Jack',
    cost: 1,
    body: 'Keep the drawn card and skip the discard.',
  },
] as const;

type AbilityId = (typeof ABILITIES)[number]['id'];

function ActionsDemo({ reduced }: { reduced: boolean }) {
  const [selectedId, setSelectedId] = useState<AbilityId>('ACE');
  const selectedAbility = ABILITIES.find((ability) => ability.id === selectedId) ?? ABILITIES[0];

  return (
    <div className={styles.actionsLayout}>
      <div className={styles.actionCards}>
        {ABILITIES.map((ability) => (
          <div key={ability.id} className={styles.actionCard}>
            <PlayingCard
              card={ability.card}
              selected={selectedId === ability.id}
              onClick={() => setSelectedId(ability.id)}
              label={`${ability.name} ability, ${ability.cost} Resolve`}
            />
            <span className={styles.costChip} aria-hidden="true">
              <strong>{ability.cost}</strong> Resolve
            </span>
          </div>
        ))}
      </div>

      <div className={styles.abilityDetail} aria-live="polite">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={selectedAbility.id}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: reduced ? 0 : 0.22 }}
          >
            <span className={styles.abilityCost}>
              {selectedAbility.cost} Resolve
            </span>
            <h3 className={styles.abilityName}>{selectedAbility.name}</h3>
            <p className={styles.abilityBody}>{selectedAbility.body}</p>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

function SocialRules() {
  return (
    <div className={styles.socialGrid}>
      <article className={styles.socialItem}>
        <span className={styles.socialKicker}>1 Influence</span>
        <h3>Claims &amp; challenges</h3>
        <p>
          Before you draw, declare KEEP, DISCARD, or name a card you will discard. Any opponent
          may challenge for 1 Influence. Truth restores 1 Resolve. A false claim costs 1
          Influence, and each challenger gains 1.
        </p>
      </article>
      <article className={styles.socialItem}>
        <span className={styles.socialKicker}>1 Influence</span>
        <h3>Negotiation</h3>
        <p>
          Offer one of your cards for one of another player's. The Joker cannot be traded. The
          proposal stays private until accepted, and the swap executes after claim judgement.
        </p>
      </article>
      <article className={styles.socialItem}>
        <span className={styles.socialKicker}>Two survivors</span>
        <h3>Final Showdown</h3>
        <p>
          Each contender secretly submits one card. Both are revealed together. The Joker holder
          holds the advantage in rank comparison.
        </p>
      </article>
    </div>
  );
}

function ShowdownDemo({ reduced }: { reduced: boolean }) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className={styles.showdownPanel}>
      <div className={styles.showdownRow}>
        <div className={styles.contender}>
          <span className={styles.contenderLabel}>Joker holder</span>
          <div className={styles.showdownCard} aria-hidden={!revealed ? undefined : true}>
            <PlayingCard card={JOKER} faceDown={!revealed} decorative />
          </div>
        </div>

        <div className={styles.versus} aria-hidden="true">
          VS
        </div>

        <div className={styles.contender}>
          <span className={styles.contenderLabel}>Challenger</span>
          <div className={styles.showdownCard} aria-hidden={!revealed ? undefined : true}>
            <PlayingCard card={KING_SPADES} faceDown={!revealed} decorative />
          </div>
        </div>
      </div>

      {!revealed ? (
        <button type="button" className={styles.revealButton} onClick={() => setRevealed(true)}>
          <Icon name="eye" size={16} />
          Reveal the choices
        </button>
      ) : (
        <AnimatePresence initial={false}>
          <motion.div
            className={styles.showdownResult}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.3 }}
            aria-live="polite"
          >
            <span className={styles.resultSeal} aria-hidden="true">
              <Icon name="crown" size={18} />
            </span>
            <div>
              <strong>The Joker holder takes the table.</strong>
              <span>The Joker beats a standard card.</span>
            </div>
          </motion.div>
        </AnimatePresence>
      )}

      {revealed ? (
        <button type="button" className={styles.replayButton} onClick={() => setRevealed(false)}>
          Run it again
        </button>
      ) : null}

      <ul className={styles.resultRules}>
        <li>
          <span>Joker vs standard</span>
          <strong>Joker wins</strong>
        </li>
        <li>
          <span>Equivalent ranks</span>
          <strong>Joker holder wins</strong>
        </li>
        <li>
          <span>No Joker, equal rank</span>
          <strong>Draw</strong>
        </li>
      </ul>
    </div>
  );
}
