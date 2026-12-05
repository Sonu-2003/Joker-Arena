import { useRef, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from '../app/router';
import { Avatar } from '../components/avatars/Avatar';
import { Brand } from '../components/brand/Brand';
import { CardBack } from '../components/cards/CardBack';
import { PlayingCard } from '../components/cards/PlayingCard';
import { Deck } from '../components/table/Deck';
import { DiscardPile } from '../components/table/DiscardPile';
import { HandFan } from '../components/table/HandFan';
import { JokerReveal } from '../components/table/JokerReveal';
import { MotionPreview } from '../components/table/MotionPreview';
import { PlayerStatusPill } from '../components/table/PlayerStatus';
import { Seat } from '../components/table/Seat';
import { TurnIndicator } from '../components/table/TurnIndicator';
import { RulesDialog } from '../components/rules/RulesDialog';
import { SettingsDialog } from '../components/settings/SettingsDialog';
import { Button, IconButton } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { cardsMatch, type Card } from '../game/cards';
import { createMockTable, createDrawQueue } from '../data/mockTable';
import { cx } from '../lib/cx';
import { opponentPositions } from '../lib/table';
import { tableAudio } from '../audio/engine';
import { useProfile } from '../state/profile';
import { useAppReducedMotion } from '../state/settings';
import { useToast } from '../state/toast';
import styles from './TableScreen.module.css';

type TableScreenProps = {
  code: string;
};

type Flight = {
  key: string;
  kind: 'draw' | 'discard';
  cards: Card[];
  from: Array<{ x: number; y: number }>;
  to: { x: number; y: number };
};

function FlipDrawCard({ card }: { card: Card }) {
  return (
    <div className={styles.flipScene}>
      <motion.div
        className={styles.flipInner}
        initial={{ rotateY: 0 }}
        animate={{ rotateY: 180 }}
        transition={{ duration: 0.6, ease: 'easeInOut' }}
      >
        <span className={cx(styles.flipFace, styles.flipBack)}>
          <CardBack />
        </span>
        <span className={cx(styles.flipFace, styles.flipFront)}>
          <PlayingCard card={card} decorative />
        </span>
      </motion.div>
    </div>
  );
}

export function TableScreen({ code }: TableScreenProps) {
  const { profile } = useProfile();
  const { notify } = useToast();
  const reduced = useAppReducedMotion();

  const [table] = useState(() => createMockTable(profile.name, profile.sigilSeed, code));
  const [hand, setHand] = useState<Card[]>(table.hand);
  const [discard, setDiscard] = useState<Card[]>(table.discard);
  const [queue, setQueue] = useState<Card[]>(() => createDrawQueue(table.hand, table.discard));
  const [selected, setSelected] = useState<string[]>([]);
  const [flipped, setFlipped] = useState<string[]>([]);
  const [flight, setFlight] = useState<Flight | null>(null);
  const [dealId, setDealId] = useState(0);
  const [revealOpen, setRevealOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  const flightDone = useRef<string | null>(null);

  const opponents = table.players.filter((player) => !player.isYou);
  const positions = opponentPositions(table.players.length);
  const turnPlayer =
    table.players.find((player) => player.id === 'mara') ??
    table.players.find((player) => !player.isYou) ??
    table.players[0];

  const nextCard = queue[0];
  const hasJoker = hand.some((card) => card.kind === 'joker');
  const selectedCards = hand.filter((card) => selected.includes(card.id));
  const [firstSelected, secondSelected] = selectedCards;
  const pair =
    firstSelected && secondSelected && cardsMatch(firstSelected, secondSelected)
      ? [firstSelected, secondSelected]
      : null;
  const firstPair = pair?.[0];
  const pairRank = firstPair && firstPair.kind === 'standard' ? firstPair.rank : null;

  const selectionHint = pairRank
    ? `Matching rank ${pairRank} — ready to discard.`
    : selectedCards.length === 2
      ? 'Those ranks do not match.'
      : selectedCards.length === 1
        ? 'One card selected — find its match.'
        : 'Tap cards to select. Match ranks to discard.';

  const toggleSelect = (card: Card) => {
    if (flight) return;
    tableAudio.select();
    setSelected((current) => {
      if (current.includes(card.id)) {
        return current.filter((id) => id !== card.id);
      }
      if (current.length >= 2) {
        const [, second] = current;
        return second ? [second, card.id] : [card.id];
      }
      return [...current, card.id];
    });
  };

  const drawCard = () => {
    if (flight) return;
    if (!nextCard) {
      notify('The deck is empty in this preview.');
      return;
    }

    tableAudio.draw();
    setQueue((current) => current.slice(1));

    if (reduced) {
      setHand((current) => [...current, nextCard]);
      return;
    }

    setFlight({
      key: `draw-${nextCard.id}-${Date.now()}`,
      kind: 'draw',
      cards: [nextCard],
      from: [{ x: 43, y: 44 }],
      to: { x: 50, y: 83 },
    });
  };

  const finishFlight = () => {
    if (!flight || flightDone.current === flight.key) return;
    flightDone.current = flight.key;

    if (flight.kind === 'draw') {
      const drawn = flight.cards[0];
      if (drawn) setHand((current) => [...current, drawn]);
    } else {
      setDiscard((current) => [...current, ...flight.cards]);
    }
    setFlight(null);
  };

  const discardPair = () => {
    const first = pair?.[0];
    const second = pair?.[1];
    if (!first || !second || flight) return;

    const pairCards = [first, second];
    const indexes = pairCards.map((card) => hand.findIndex((item) => item.id === card.id));
    const center = (hand.length - 1) / 2;
    tableAudio.discard();

    setHand((current) => current.filter((card) => !pairCards.some((item) => item.id === card.id)));
    setSelected([]);
    setFlipped((current) => current.filter((id) => !pairCards.some((item) => item.id === id)));

    if (reduced) {
      setDiscard((current) => [...current, ...pairCards]);
      return;
    }

    setFlight({
      key: `discard-${first.id}-${Date.now()}`,
      kind: 'discard',
      cards: pairCards,
      from: indexes.map((index, position) => ({
        x: Math.min(88, Math.max(12, 50 + (index - center) * 4.4)),
        y: 82 + position * 1.4,
      })),
      to: { x: 57, y: 44 },
    });
  };

  const flipCard = () => {
    if (flight) return;
    const targetId = selected[0] ?? hand[hand.length - 1]?.id;
    const target = targetId ? hand.find((card) => card.id === targetId) : undefined;
    if (!target) return;

    tableAudio.card();
    setFlipped((current) =>
      current.includes(target.id)
        ? current.filter((id) => id !== target.id)
        : [...current, target.id],
    );
  };

  const revealJoker = () => {
    if (!hasJoker) {
      notify('The Joker is not in your hand in this mock deal.');
      return;
    }
    tableAudio.reveal();
    setRevealOpen(true);
  };

  const dealAgain = () => {
    setHand([...table.hand]);
    setDiscard([...table.discard]);
    setQueue(createDrawQueue(table.hand, table.discard));
    setSelected([]);
    setFlipped([]);
    setFlight(null);
    setRevealOpen(false);
    flightDone.current = null;
    setDealId((current) => current + 1);
    notify('Opening deal replayed — preview only.');
  };

  const baseYou = table.players.find((player) => player.isYou);
  const you = baseYou ? { ...baseYou, cardCount: hand.length } : null;

  return (
    <div className={styles.screen}>
      <header className={styles.tableBar}>
        <div className={styles.barLeft}>
          <Link to={`/lobby/${code}`} className={styles.backButton} aria-label="Return to the lobby">
            <Icon name="arrowLeft" size={17} />
          </Link>
          <Brand compact />
          <span className={styles.codeChip}>{code}</span>
        </div>

        <div className={styles.barCenter}>
          <span className={styles.roundInfo}>
            Round {table.round} <span className={styles.roundDot}>·</span> Turn {table.turn}
          </span>
          {turnPlayer ? <TurnIndicator name={turnPlayer.name} /> : null}
        </div>

        <div className={styles.barRight}>
          <span className={styles.previewTag} title="Frontend preview with mock data. No rules engine or network.">
            <span className={styles.previewDot} aria-hidden="true" />
            Preview table
          </span>
          <IconButton icon="help" label="How to play" onClick={() => setRulesOpen(true)} />
          <IconButton icon="settings" label="Settings" onClick={() => setSettingsOpen(true)} />
        </div>
      </header>

      <main className={styles.stage}>
        <div className={styles.felt} aria-hidden="true" />
        <div className={styles.feltRing} aria-hidden="true" />
        <div className={styles.monogram} aria-hidden="true">
          JT
        </div>

        {opponents.map((player, index) => {
          const position = positions[index];
          if (!position) return null;
          return (
            <Seat
              key={player.id}
              player={player}
              isTurn={player.id === turnPlayer?.id}
              className={cx(styles.atSeat, position.y > 60 && styles.lowSeat)}
              style={
                {
                  '--seat-x': `${position.x}%`,
                  '--seat-y': `${position.y}%`,
                } as CSSProperties
              }
            />
          );
        })}

        <motion.div
          className={styles.pileArea}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <Deck count={queue.length} onDraw={drawCard} disabled={Boolean(flight)} />
          <div className={styles.pileCaption} aria-hidden="true">
            <span />
            <em>the table</em>
            <span />
          </div>
          <DiscardPile cards={discard} />
        </motion.div>

        {flight
          ? flight.cards.map((card, index) => {
              const from = flight.from[index] ?? flight.to;
              const last = index === flight.cards.length - 1;
              return (
                <motion.div
                  key={`${flight.key}-${card.id}`}
                  className={styles.flight}
                  initial={{
                    left: `${from.x}%`,
                    top: `${from.y}%`,
                    rotate: flight.kind === 'draw' ? -4 : 0,
                    scale: 1,
                  }}
                  animate={{
                    left: `${flight.to.x}%`,
                    top: `${flight.to.y}%`,
                    rotate: flight.kind === 'draw' ? 2 : index * 8 - 4,
                    scale: flight.kind === 'discard' ? 0.84 : 1,
                  }}
                  transition={{
                    duration: flight.kind === 'draw' ? 0.62 : 0.52,
                    delay: index * 0.09,
                    ease: [0.3, 0.7, 0.2, 1],
                  }}
                  {...(last ? { onAnimationComplete: finishFlight } : {})}
                >
                  {flight.kind === 'draw' ? (
                    <FlipDrawCard card={card} />
                  ) : (
                    <PlayingCard card={card} decorative />
                  )}
                </motion.div>
              );
            })
          : null}

        <div className={styles.handDock}>
          <div className={styles.dockBar}>
            <div className={styles.youBlock}>
              <Avatar
                name={you?.name ?? profile.name}
                seed={you?.sigilSeed ?? profile.sigilSeed}
                size={38}
                online
              />
              <div className={styles.youText}>
                <span className={styles.youName}>
                  {you?.name ?? profile.name}
                  <span className={styles.youChip}>You</span>
                </span>
                <span className={styles.youMeta}>
                  {hand.length} cards · {you?.status === 'eliminated' ? 'out' : 'in play'}
                </span>
              </div>
              <PlayerStatusPill status="active" className={styles.youStatus} />
            </div>

            <p className={styles.hint} aria-live="polite">
              {selectionHint}
            </p>

            <div className={styles.dockActions}>
              <Button
                variant="ghost"
                size="sm"
                iconLeft="sparkles"
                onClick={() => setPreviewOpen(true)}
              >
                Rehearsal
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={discardPair}
                disabled={!pair || Boolean(flight)}
                title={pair ? 'Discard the matching pair' : 'Select two matching ranks first'}
              >
                Discard pair
              </Button>
              <Button
                variant="ghost"
                size="sm"
                iconLeft="star"
                onClick={revealJoker}
                disabled={!hasJoker}
                title={hasJoker ? 'Reveal the Joker' : 'The Joker is not in this hand'}
              >
                Reveal
              </Button>
            </div>
          </div>

          <HandFan
            key={dealId}
            dealId={dealId}
            cards={hand}
            selectedIds={selected}
            flippedIds={flipped}
            onSelect={toggleSelect}
            disabled={Boolean(flight)}
          />
        </div>

      </main>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />

      <MotionPreview
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        onDeal={() => {
          setPreviewOpen(false);
          dealAgain();
        }}
        onDraw={() => {
          setPreviewOpen(false);
          drawCard();
        }}
        onFlip={() => {
          setPreviewOpen(false);
          flipCard();
        }}
        onDiscard={() => {
          setPreviewOpen(false);
          discardPair();
        }}
        onReveal={() => {
          setPreviewOpen(false);
          revealJoker();
        }}
        canDraw={Boolean(nextCard)}
        canFlip={hand.length > 0}
        canDiscard={Boolean(pair)}
        canReveal={hasJoker}
        busy={Boolean(flight)}
      />

      <AnimatePresence>
        {revealOpen ? <JokerReveal onClose={() => setRevealOpen(false)} /> : null}
      </AnimatePresence>
    </div>
  );
}
