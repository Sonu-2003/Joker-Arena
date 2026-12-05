import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from '../app/router';
import { Avatar } from '../components/avatars/Avatar';
import { Brand } from '../components/brand/Brand';
import { PlayingCard } from '../components/cards/PlayingCard';
import { Deck } from '../components/table/Deck';
import { DiscardPile } from '../components/table/DiscardPile';
import { HandFan } from '../components/table/HandFan';
import { JokerReveal } from '../components/table/JokerReveal';
import { PlayerStatusPill } from '../components/table/PlayerStatus';
import { Seat } from '../components/table/Seat';
import { TurnIndicator } from '../components/table/TurnIndicator';
import { RulesDialog } from '../components/rules/RulesDialog';
import { SettingsDialog } from '../components/settings/SettingsDialog';
import { Button, IconButton } from '../components/ui/Button';
import { Icon } from '../components/ui/Icon';
import { cardById, type Card } from '../game/cards';
import type { Player } from '../data/mockTable';
import { cx } from '../lib/cx';
import { opponentPositions } from '../lib/table';
import { tableAudio } from '../audio/engine';
import { useProfile } from '../state/profile';
import { useMultiplayer } from '../state/multiplayer';
import { useToast } from '../state/toast';
import styles from './TableScreen.module.css';

type TableScreenProps = {
  code: string;
};

function slugSeed(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'guest';
}

function toPlayer(
  seatIndex: number,
  name: string,
  status: string,
  handCount: number,
  isYou: boolean,
): Player {
  return {
    id: `seat-${seatIndex}`,
    name,
    sigilSeed: slugSeed(name),
    cardCount: handCount,
    status:
      status === 'ELIMINATED' || status === 'LEFT'
        ? 'eliminated'
        : status === 'ACTIVE'
          ? 'active'
          : 'waiting',
    isHost: false,
    isYou,
    voice: 'off',
    connected: true,
  };
}

/**
 * Live table. Every card, turn, and outcome comes from the server's redacted
 * snapshot; this screen only sends action intents and renders the result.
 */
export function TableScreen({ code }: TableScreenProps) {
  const { profile } = useProfile();
  const { notify } = useToast();
  const { status: connection, state: game, seat: mySeat, error, act } = useMultiplayer();

  const [selected, setSelected] = useState<string[]>([]);
  const [revealOpen, setRevealOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  useEffect(() => {
    if (error) notify(error);
  }, [error, notify]);

  // A new authoritative version supersedes any local highlight.
  const version = game?.version ?? 0;
  useEffect(() => {
    setSelected([]);
  }, [version]);

  const hand = useMemo<Card[]>(
    () => (game?.you?.hand ?? []).map((cardId) => cardById(cardId)),
    [game],
  );
  const discardCards = useMemo<Card[]>(
    () => (game?.discard ?? []).map((entry) => cardById(entry.cardId)),
    [game],
  );

  if (!game) {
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
        </header>
        <div className={styles.waitingState} role="note">
          <p>
            <strong>Waiting for the deal.</strong>{' '}
            {connection === 'connected'
              ? 'The host starts the table from the lobby.'
              : 'Not connected — open or join the room to take your seat.'}
            {error ? ` ${error}` : ''}
          </p>
          <p>
            <Link to={`/lobby/${code}`}>Return to the lobby</Link>
          </p>
        </div>
      </div>
    );
  }

  const isGameOver = game.phase === 'GAME_OVER';
  const isMyTurn = mySeat !== null && game.activeSeat === mySeat && !isGameOver;
  const mySeatInfo = mySeat === null ? undefined : game.seats.find((seat) => seat.seatIndex === mySeat);
  const isOut = mySeatInfo?.status === 'ELIMINATED' || mySeatInfo?.status === 'LEFT';
  const turnSeat = game.seats.find((seat) => seat.seatIndex === game.activeSeat);
  const winnerSeatInfo =
    game.winnerSeat === null ? undefined : game.seats.find((seat) => seat.seatIndex === game.winnerSeat);

  const opponents = game.seats
    .filter((seat) => seat.seatIndex !== mySeat)
    .map((seat) => toPlayer(seat.seatIndex, seat.name, seat.status, seat.handCount, false));
  const positions = opponentPositions(game.seats.length);

  const hasJoker = hand.some((card) => card.kind === 'joker');
  const drawnCard = game.drawn && isMyTurn ? cardById(game.drawn.cardId) : null;
  const canDrawFromDeck = isMyTurn && game.phase === 'AWAITING_DRAW' && game.deckCount > 0;
  const canDrawFromHand = isMyTurn && game.phase === 'AWAITING_TARGET';

  const selectionHint = isGameOver
    ? game.winnerSeat === null
      ? 'The table ends without a winner.'
      : game.winnerSeat === mySeat
        ? 'You take the table — well played.'
        : `${winnerSeatInfo?.name ?? 'Someone'} takes the table.`
    : isOut
      ? 'You are out. Watch the table play on.'
      : !isMyTurn
        ? `${turnSeat?.name ?? 'Another player'} is playing…`
        : game.phase === 'AWAITING_DRAW'
          ? game.source === 'DECK'
            ? 'Your draw — take a card from the deck.'
            : 'Choose a player to draw a card from their hand.'
          : game.phase === 'AWAITING_TARGET'
            ? 'Tap a player to draw an unknown card from their hand.'
            : game.phase === 'AWAITING_MATCH'
              ? 'Your drawn card matches — tap a matching card in your hand.'
              : 'No match. Tap a card in your hand — or the drawn card — to discard.';

  const drawFromDeck = () => {
    if (!canDrawFromDeck) return;
    tableAudio.draw();
    act({ type: 'DRAW_FROM_DECK' });
  };

  const drawFromHand = (targetSeat: number) => {
    if (!canDrawFromHand) return;
    tableAudio.draw();
    act({ type: 'DRAW_FROM_HAND', targetSeat });
  };

  const toggleSelect = (card: Card) => {
    if (!isMyTurn) return;
    const pending = game.pending;
    if (pending?.type === 'MATCH' && pending.options.includes(card.id)) {
      tableAudio.discard();
      setSelected([]);
      act({ type: 'CHOOSE_MATCH', cardId: card.id });
      return;
    }
    if (pending?.type === 'DISCARD' && pending.options.includes(card.id)) {
      tableAudio.discard();
      setSelected([]);
      act({ type: 'CHOOSE_DISCARD', cardId: card.id });
      return;
    }
    tableAudio.select();
    setSelected((current) => (current.includes(card.id) ? [] : [card.id]));
  };

  const discardDrawn = () => {
    if (!drawnCard || !isMyTurn) return;
    if (game.pending?.type !== 'DISCARD' || !game.pending.options.includes(drawnCard.id)) return;
    tableAudio.discard();
    setSelected([]);
    act({ type: 'CHOOSE_DISCARD', cardId: drawnCard.id });
  };

  const revealJoker = () => {
    if (!hasJoker) {
      notify('The Joker is not in your hand.');
      return;
    }
    tableAudio.reveal();
    setRevealOpen(true);
  };

  const forfeit = () => {
    if (isGameOver || isOut) return;
    act({ type: 'FORFEIT' });
    notify('You have forfeited your seat.');
  };

  const youName = mySeatInfo?.name ?? profile.name;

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
            Round {game.round} <span className={styles.roundDot}>·</span> Turn {game.turnNumber}
          </span>
          {!isGameOver && turnSeat ? <TurnIndicator name={turnSeat.name} seconds={45} /> : null}
        </div>

        <div className={styles.barRight}>
          <span className={styles.previewTag} title="Live server-authoritative table.">
            <span className={styles.previewDot} aria-hidden="true" />
            Live table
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

        {isGameOver ? (
          <div className={styles.resultBanner} role="status">
            {game.winnerSeat === null
              ? 'The table ends without a winner.'
              : game.winnerSeat === mySeat
                ? `You win the table, ${youName}.`
                : `${winnerSeatInfo?.name ?? 'Another player'} wins the table.`}
          </div>
        ) : null}

        {opponents.map((player, index) => {
          const position = positions[index];
          const seatInfo = game.seats.find((seat) => seat.seatIndex === Number(player.id.replace('seat-', '')));
          if (!position) return null;
          const targetable = canDrawFromHand && player.status === 'active' && player.cardCount > 0;
          return (
            <Seat
              key={player.id}
              player={player}
              isTurn={player.id === `seat-${game.activeSeat}`}
              className={cx(styles.atSeat, position.y > 60 && styles.lowSeat)}
              style={
                {
                  '--seat-x': `${position.x}%`,
                  '--seat-y': `${position.y}%`,
                } as CSSProperties
              }
              {...(targetable && seatInfo ? { onSelect: () => drawFromHand(seatInfo.seatIndex) } : {})}
            />
          );
        })}

        <motion.div
          className={styles.pileArea}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <Deck count={game.deckCount} onDraw={drawFromDeck} disabled={!canDrawFromDeck} />
          <div className={styles.pileCaption} aria-hidden="true">
            <span />
            <em>the table</em>
            <span />
          </div>
          <DiscardPile cards={discardCards} />
          {drawnCard ? (
            <button
              type="button"
              className={styles.drawnWrap}
              onClick={discardDrawn}
              disabled={game.pending?.type !== 'DISCARD'}
              title={
                game.pending?.type === 'DISCARD'
                  ? 'Discard the drawn card'
                  : 'Your drawn card'
              }
            >
              <PlayingCard card={drawnCard} decorative />
              <span className={styles.drawnLabel}>Drawn</span>
            </button>
          ) : null}
        </motion.div>

        <div className={styles.handDock}>
          <div className={styles.dockBar}>
            <div className={styles.youBlock}>
              <Avatar name={youName} seed={slugSeed(youName)} size={38} online={connection === 'connected'} />
              <div className={styles.youText}>
                <span className={styles.youName}>
                  {youName}
                  <span className={styles.youChip}>You</span>
                </span>
                <span className={styles.youMeta}>
                  {hand.length} cards · {isOut ? 'out' : isGameOver ? 'table over' : 'in play'}
                </span>
              </div>
              <PlayerStatusPill status={isOut ? 'eliminated' : 'active'} className={styles.youStatus} />
            </div>

            <p className={styles.hint} aria-live="polite">
              {selectionHint}
            </p>

            <div className={styles.dockActions}>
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
              {!isGameOver && !isOut ? (
                <Button variant="ghost" size="sm" onClick={forfeit}>
                  Forfeit seat
                </Button>
              ) : null}
            </div>
          </div>

          <HandFan
            cards={hand}
            selectedIds={selected}
            flippedIds={[]}
            onSelect={toggleSelect}
            disabled={!isMyTurn}
          />
        </div>
      </main>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />

      <AnimatePresence>
        {revealOpen ? <JokerReveal onClose={() => setRevealOpen(false)} /> : null}
      </AnimatePresence>
    </div>
  );
}
