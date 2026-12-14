import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Link } from '../../app/router';
import { Avatar } from '../../components/avatars/Avatar';
import { Brand } from '../../components/brand/Brand';
import { PlayingCard } from '../../components/cards/PlayingCard';
import { Deck } from '../../components/table/Deck';
import { DiscardPile } from '../../components/table/DiscardPile';
import { HandFan } from '../../components/table/HandFan';
import { Seat } from '../../components/table/Seat';
import { TurnIndicator } from '../../components/table/TurnIndicator';
import { RulesDialog } from '../../components/rules/RulesDialog';
import { SettingsDialog } from '../../components/settings/SettingsDialog';
import { Button, IconButton } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Icon } from '../../components/ui/Icon';
import {
  DECK,
  cardById,
  cardLabel,
  shortLabel,
  sortHand,
  type Card,
} from '../../game/cards';
import type { Player } from '../../data/mockTable';
import { cx } from '../../lib/cx';
import { opponentPositions } from '../../lib/table';
import { tableAudio } from '../../audio/engine';
import { useToast } from '../../state/toast';
import type {
  ClientAction,
  MultiplayerEvent,
  MultiplayerNegotiation,
  MultiplayerSeat,
  MultiplayerState,
  V2AbilityId,
  V2ClaimType,
} from '../../lib/multiplayer';
import styles from '../TableScreen.module.css';

/**
 * Shared felt surface for both multiplayer and single-player. Multiplayer feeds
 * it the server's redacted snapshots and socket actions; single-player feeds it
 * the same shape produced locally by `redactV2State` and the local reducer.
 */
export type TableSurfaceProps = {
  readonly game: MultiplayerState;
  readonly events: readonly MultiplayerEvent[];
  readonly mySeat: number | null;
  readonly spectator: boolean;
  readonly connected: boolean;
  readonly tag: string;
  readonly backTo: string;
  readonly backLabel: string;
  readonly liveLabel: string;
  readonly sourceNote: string;
  readonly selfName: string;
  readonly leaveTo: string;
  /** False for local tables with no enforced turn clock. Defaults to true. */
  readonly timed?: boolean;
  readonly onAct: (action: ClientAction) => void;
  readonly onRestart?: () => void;
};

const PHASE_LABEL: Record<string, string> = {
  AWAITING_DRAW: 'Draw',
  AWAITING_TARGET: 'Choose a hand',
  AWAITING_MATCH: 'Match',
  AWAITING_DISCARD: 'Discard',
  AWAITING_CLAIM: 'Claim',
  AWAITING_NEGOTIATION: 'Negotiation',
  SHOWDOWN_SETUP: 'Final Showdown',
  SHOWDOWN_REVEAL: 'The reveal',
  SHOWDOWN_RESOLVE: 'The verdict',
  SHOWDOWN_END: 'The verdict',
  GAME_OVER: 'Table over',
};

const CLAIM_LABEL: Record<V2ClaimType, string> = {
  KEEP: 'Keep',
  DISCARD: 'Discard',
  DISCARD_TARGET: 'Discard named',
};

const END_LABEL: Record<string, string> = {
  LAST_WITH_JOKER: 'Last hand with the Joker',
  SHOWDOWN: 'Final Showdown',
  DRAW: 'The table draws',
  ABANDONED: 'The table was abandoned',
};

const ABILITY_INFO: Record<
  V2AbilityId,
  { readonly title: string; readonly cost: number; readonly body: string }
> = {
  ACE: { title: 'Ace', cost: 1, body: 'Cancel a pending match.' },
  KING: { title: 'King', cost: 2, body: 'Redirect your deck draw to a hand.' },
  QUEEN: { title: 'Queen', cost: 1, body: 'Protect one discard option.' },
  JACK: { title: 'Jack', cost: 1, body: 'Keep the card you drew.' },
};

const CLAIM_OPTIONS: ReadonlyArray<{
  readonly type: V2ClaimType;
  readonly title: string;
  readonly body: string;
}> = [
  {
    type: 'KEEP',
    title: 'Keep the draw',
    body: 'You claim the card you draw will stay in your hand at the end of the turn.',
  },
  {
    type: 'DISCARD',
    title: 'Discard the draw',
    body: 'You claim the card you draw will be discarded this turn.',
  },
  {
    type: 'DISCARD_TARGET',
    title: 'Discard a named card',
    body: 'You claim one named card from your hand will be discarded this turn.',
  },
];

function slugSeed(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'guest';
}

function safeCard(id: string | null | undefined): Card | null {
  if (!id) return null;
  try {
    return cardById(id);
  } catch {
    return null;
  }
}

function cardText(id: string | null | undefined): string {
  const card = safeCard(id);
  return card ? shortLabel(card) : '?';
}

function toPlayer(seat: MultiplayerSeat): Player {
  return {
    id: `seat-${seat.seatIndex}`,
    name: seat.name,
    sigilSeed: slugSeed(seat.name),
    cardCount: seat.handCount,
    status:
      seat.status === 'ELIMINATED' || seat.status === 'LEFT'
        ? 'eliminated'
        : seat.status === 'ACTIVE'
          ? 'active'
          : 'waiting',
    isHost: false,
    isYou: false,
    voice: 'off',
    connected: true,
  };
}

function playerName(seats: readonly MultiplayerSeat[], seat: number | null, fallback = 'Another player'): string {
  if (seat === null) return fallback;
  return seats.find((entry) => entry.seatIndex === seat)?.name ?? fallback;
}

function pNum(payload: Record<string, unknown>, key: string): number | null {
  const value = payload[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function pStr(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  return typeof value === 'string' ? value : null;
}

export function eventLine(
  event: MultiplayerEvent,
  seats: readonly MultiplayerSeat[],
  viewerSeat: number | null,
): string | null {
  const at = (seat: number | null) => playerName(seats, seat);
  switch (event.type) {
    case 'GAME_STARTED':
    case 'REMATCH_STARTED':
      return 'The table is dealt.';
    case 'HAND_DEALT':
      return event.seat === viewerSeat ? 'Your five cards are dealt.' : null;
    case 'TURN_STARTED':
      return `${at(pNum(event.payload, 'seat') ?? event.seat)} begins a turn.`;
    case 'CARD_DRAWN': {
      if (event.seat !== viewerSeat) return null;
      const card = safeCard(pStr(event.payload, 'cardId'));
      const from = pStr(event.payload, 'from');
      return card
        ? `You draw ${cardLabel(card)}${from === 'HAND' ? ' from a hand' : ' from the deck'}.`
        : 'You draw a card.';
    }
    case 'JOKER_DRAWN':
      return pNum(event.payload, 'seat') === viewerSeat
        ? 'You draw the Joker.'
        : 'The Joker is drawn.';
    case 'JOKER_TRANSFERRED':
      return pStr(event.payload, 'reason') === 'CODA'
        ? 'The Joker finds the last hand.'
        : 'The Joker changes hands.';
    case 'PLAYER_ELIMINATED':
      return `${at(pNum(event.payload, 'seat'))} is out.`;
    case 'MATCH_DISCARDED':
      return `${at(pNum(event.payload, 'seat'))} discards a matching pair.`;
    case 'CARD_DISCARDED': {
      const card = safeCard(pStr(event.payload, 'cardId'));
      return card
        ? `${at(pNum(event.payload, 'seat'))} discards ${cardLabel(card)}.`
        : `${at(pNum(event.payload, 'seat'))} discards.`;
    }
    case 'TURN_ENDED':
      return null;
    case 'FORFEIT':
      return `${at(pNum(event.payload, 'seat'))} forfeits.`;
    case 'ABILITY_USED':
      return `${at(pNum(event.payload, 'seat'))} plays the ${pStr(event.payload, 'ability') ?? 'court card'}.`;
    case 'CLAIM_MADE': {
      const type = pStr(event.payload, 'type') as V2ClaimType | null;
      return `${at(pNum(event.payload, 'seat'))} claims ${type ? CLAIM_LABEL[type].toLowerCase() : 'a result'}.`;
    }
    case 'CLAIM_JUDGED': {
      const outcome = pStr(event.payload, 'outcome');
      const card = safeCard(pStr(event.payload, 'cardId'));
      const head = outcome === 'TRUE' ? 'True' : outcome === 'FALSE' ? 'False' : 'Void';
      return `Claim judged ${head.toLowerCase()}${card ? ` · ${shortLabel(card)}` : ''}.`;
    }
    case 'CHALLENGE':
      return `${at(pNum(event.payload, 'challengerSeat'))} challenges ${at(pNum(event.payload, 'claimantSeat'))}.`;
    case 'NEGOTIATION_PROPOSED':
      return pNum(event.payload, 'fromSeat') === viewerSeat
        ? 'You propose an exchange.'
        : pNum(event.payload, 'toSeat') === viewerSeat
          ? 'An exchange is proposed to you.'
          : null;
    case 'NEGOTIATION_CONSENTED':
      return 'An exchange is agreed; it waits for the turn to settle.';
    case 'NEGOTIATION_DECLINED':
      return 'An exchange is declined.';
    case 'NEGOTIATION_EXPIRED':
      return 'An exchange expires.';
    case 'NEGOTIATION_CANCELLED':
      return 'An exchange is cancelled.';
    case 'EXCHANGE':
      return `${at(pNum(event.payload, 'fromSeat'))} and ${at(pNum(event.payload, 'toSeat'))} complete an exchange.`;
    case 'SHOWDOWN_STARTED':
      return 'The Final Showdown begins — choices are sealed.';
    case 'SHOWDOWN_RESOLVED':
      return pNum(event.payload, 'winnerSeat') === null
        ? 'The Final Showdown ends in a draw.'
        : `${at(pNum(event.payload, 'winnerSeat'))} takes the Final Showdown.`;
    case 'GAME_OVER':
      return 'The table ends.';
    case 'EVENT_APPLIED': {
      const name = pStr(event.payload, 'event');
      const seat = pNum(event.payload, 'playerSeat');
      const duration = pStr(event.payload, 'duration');
      const suffix = duration ? ` (${duration})` : '';
      if (name === 'BOUNTY') {
        const after = pNum(event.payload, 'influenceAfter');
        return seat === viewerSeat
          ? `BOUNTY: +1 Influence${after !== null ? ` (${after}/3)` : ''}.`
          : `${at(seat)} gains +1 Influence.`;
      }
      if (name === 'DEBT') {
        const after = pNum(event.payload, 'influenceAfter');
        return seat === viewerSeat
          ? `DEBT: -1 Influence${after !== null ? ` (${after}/3)` : ''}.`
          : `${at(seat)} loses 1 Influence.`;
      }
      if (name === 'GUARD') {
        return seat === viewerSeat
          ? `GUARD: Your next forced discard may exclude one card${suffix}.`
          : `${at(seat)} has GUARD protection${suffix}.`;
      }
      if (name === 'WARD') {
        return seat === viewerSeat
          ? `WARD: You are immune to Influence loss${suffix}.`
          : `${at(seat)} has WARD immunity${suffix}.`;
      }
      if (name === 'COURT') {
        const target = pNum(event.payload, 'targetSeat');
        if (seat !== viewerSeat && target !== viewerSeat) {
          return `${at(seat)} calls COURT on ${at(target)}.`;
        }
        if (target === viewerSeat) {
          const after = pNum(event.payload, 'targetInfluenceAfter');
          return `COURT: You lose 1 Influence${after !== null ? ` (${after}/3)` : ''}.`;
        }
        const after = pNum(event.payload, 'targetInfluenceAfter');
        return `COURT: ${at(target)} loses 1 Influence${after !== null ? ` (${after}/3)` : ''}.`;
      }
      if (name === 'FATE') {
        return seat === viewerSeat
          ? `FATE: Your next turn is skipped${suffix}.`
          : `${at(seat)}'s next turn is skipped${suffix}.`;
      }
      return null;
    }
    case 'BOUNTY': {
      const seat = pNum(event.payload, 'playerSeat');
      const influenceAfter = pNum(event.payload, 'influenceAfter');
      if (seat === viewerSeat) {
        return `BOUNTY: +1 Influence (${influenceAfter}/3).`;
      }
      return `${at(seat)} gains +1 Influence.`;
    }
    case 'DEBT': {
      const seat = pNum(event.payload, 'playerSeat');
      const influenceAfter = pNum(event.payload, 'influenceAfter');
      if (seat === viewerSeat) {
        return `DEBT: -1 Influence (${influenceAfter}/0).`;
      }
      return `${at(seat)} loses -1 Influence.`;
    }
    case 'GUARD': {
      const seat = pNum(event.payload, 'playerSeat');
      const duration = pStr(event.payload, 'duration');
      if (seat === viewerSeat) {
        return `GUARD: Next forced discard may exclude one non-Joker card (${duration}).`;
      }
      return `${at(seat)} has GUARD protection (${duration}).`;
    }
    case 'WARD': {
      const seat = pNum(event.payload, 'playerSeat');
      const duration = pStr(event.payload, 'duration');
      if (seat === viewerSeat) {
        return `WARD: Immune to Influence loss (${duration}).`;
      }
      return `${at(seat)} has WARD immunity (${duration}).`;
    }
    case 'COURT': {
      const playerSeat = pNum(event.payload, 'playerSeat');
      const targetSeat = pNum(event.payload, 'targetSeat');
      const targetInfluenceAfter = pNum(event.payload, 'targetInfluenceAfter');
      if (playerSeat === viewerSeat) {
        const targetName = targetSeat !== null ? at(targetSeat) : '?';
        return `COURT: ${targetName} loses -1 Influence (${targetInfluenceAfter}/0).`;
      }
      return null;
    }
    case 'FATE': {
      const seat = pNum(event.payload, 'playerSeat');
      if (seat === viewerSeat) {
        return 'FATE: Your next turn is skipped.';
      }
      return `${at(seat)}'s next turn is skipped.`;
    }
    default:
      return null;
  }
}

function ResourceChips({
  resolve,
  influence,
}: {
  readonly resolve: number;
  readonly influence: number;
}) {
  return (
    <span className={styles.resources} aria-label={`${resolve} resolve, ${influence} influence`}>
      <span className={styles.resource} title="Resolve">
        <span className={styles.resourceMark} aria-hidden="true">
          ◆
        </span>
        {resolve}
      </span>
      <span className={styles.resource} title="Influence">
        <span className={styles.resourceMark} aria-hidden="true">
          ✦
        </span>
        {influence}
      </span>
    </span>
  );
}

export function TableSurface({
  game,
  events,
  mySeat,
  spectator,
  connected,
  tag,
  backTo,
  backLabel,
  liveLabel,
  sourceNote,
  selfName,
  leaveTo,
  timed = true,
  onAct,
  onRestart,
}: TableSurfaceProps) {
  const { notify } = useToast();

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);

  const [claimOpen, setClaimOpen] = useState(false);
  const [claimType, setClaimType] = useState<V2ClaimType>('KEEP');
  const [claimCardId, setClaimCardId] = useState<string | null>(null);
  const [negotiationOpen, setNegotiationOpen] = useState(false);
  const [negTarget, setNegTarget] = useState(-1);
  const [negOffered, setNegOffered] = useState('');
  const [negRequested, setNegRequested] = useState('');
  const [queenOpen, setQueenOpen] = useState(false);
  const [targetMode, setTargetMode] = useState<'KING' | null>(null);
  const [showdownPick, setShowdownPick] = useState<string | null>(null);

  const [nowTick, setNowTick] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setTargetMode(null);
    setQueenOpen(false);
    setShowdownPick(null);
  }, [game.version]);

  const hand = useMemo<Card[]>(
    () => sortHand((game.you?.hand ?? []).map((cardId) => cardById(cardId))),
    [game.you?.hand],
  );
  const handIds = useMemo(() => hand.map((card) => card.id), [hand]);
  const discardCards = useMemo<Card[]>(
    () => (game.discard ?? []).map((entry) => cardById(entry.cardId)),
    [game.discard],
  );

  const recentEvents = useMemo(() => {
    const lines: string[] = [];
    for (const event of events) {
      const line = eventLine(event, game.seats, mySeat);
      if (line) lines.push(line);
    }
    return lines.slice(-7);
  }, [events, game.seats, mySeat]);

  const pendingProposal = game.negotiations.find(
    (entry) => entry.status === 'PENDING' && entry.toSeat === mySeat,
  );
  const panelAutoRef = useRef<string | null>(null);
  useEffect(() => {
    const id = pendingProposal?.proposalId ?? null;
    if (!id || panelAutoRef.current === id) return;
    panelAutoRef.current = id;
    if (window.matchMedia('(max-width: 900px)').matches) setPanelOpen(true);
  }, [pendingProposal?.proposalId]);

  const isGameOver = game.phase === 'GAME_OVER';
  const mySeatInfo =
    mySeat === null || mySeat < 0
      ? undefined
      : game.seats.find((seat) => seat.seatIndex === mySeat);
  const isOut = mySeatInfo?.status === 'ELIMINATED' || mySeatInfo?.status === 'LEFT';
  const isSpectator = spectator || mySeat === null || mySeat < 0;
  const isMyTurn =
    !isGameOver &&
    !isSpectator &&
    !isOut &&
    !game.phase.startsWith('SHOWDOWN') &&
    game.activeSeat === mySeat;
  const turnSeat = game.seats.find((seat) => seat.seatIndex === game.activeSeat);
  const winnerSeatInfo =
    game.winnerSeat === null
      ? undefined
      : game.seats.find((seat) => seat.seatIndex === game.winnerSeat);
  const showdown = game.showdown;
  const isContender =
    showdown !== null && mySeat !== null && showdown.contenders.includes(mySeat);
  const myShowdownChoice =
    showdown !== null && mySeat !== null ? showdown.secretChoices[mySeat] : undefined;
  const showdownChoosing =
    game.phase === 'SHOWDOWN_SETUP' && isContender && myShowdownChoice === undefined;

  const pending = isMyTurn ? game.pending : null;
  const legalOptions = pending?.options ?? [];
  // Hand cards are actionable only for a pending match/discard choice or a
  // sealed showdown pick — never merely because it is the viewer's turn.
  const canSelectHand =
    showdownChoosing ||
    (isMyTurn && (pending?.type === 'MATCH' || pending?.type === 'DISCARD'));
  const highlightedIds = showdownChoosing
    ? showdownPick
      ? [showdownPick]
      : []
    : pending?.type === 'MATCH'
      ? [...legalOptions]
      : [];
  const drawnCard = game.drawn ? safeCard(game.drawn.cardId) : null;
  const canDrawDeck = isMyTurn && game.phase === 'AWAITING_DRAW' && game.deckCount > 0;
  const canDrawHand = isMyTurn && game.phase === 'AWAITING_TARGET';
  const targetingHand = canDrawHand || (isMyTurn && targetMode === 'KING');
  const preDraw = game.phase === 'AWAITING_DRAW' || game.phase === 'AWAITING_TARGET';
  const myInfluence = game.you?.resources.influence ?? 0;
  const myResolve = game.you?.resources.resolve ?? 0;
  const canClaim =
    isMyTurn && preDraw && game.claim === null && myInfluence >= 1;
  const alreadyProposedThisTurn = game.negotiations.some(
    (entry) => entry.fromSeat === mySeat && entry.turnNumber === game.turnNumber,
  );
  const canPropose =
    isMyTurn && preDraw && myInfluence >= 1 && !alreadyProposedThisTurn;
  const claim = game.claim;
  const canChallenge =
    claim !== null &&
    claim.seat !== mySeat &&
    !isSpectator &&
    !isOut &&
    myInfluence >= 1 &&
    !claim.challengers.includes(mySeat ?? -1);
  const activeOpponents = game.seats.filter(
    (seat) => seat.status === 'ACTIVE' && seat.seatIndex !== mySeat,
  );
  const secondsLeft =
    game.deadlineAt === null
      ? null
      : Math.max(0, Math.ceil((game.deadlineAt - nowTick) / 1000));

  const hasRank = (rank: string) =>
    handIds.some((id) => id !== 'JOKER' && id.startsWith(rank));
  const abilityState: Record<V2AbilityId, { disabled: boolean; reason: string }> = {
    ACE: {
      disabled: !isMyTurn || game.phase !== 'AWAITING_MATCH' || !hasRank('A') || myResolve < 1,
      reason: game.phase !== 'AWAITING_MATCH' ? 'Only against a pending match' : 'Needs an Ace',
    },
    KING: {
      disabled:
        !isMyTurn ||
        game.phase !== 'AWAITING_DRAW' ||
        game.deckCount === 0 ||
        !hasRank('K') ||
        myResolve < 2,
      reason: game.phase !== 'AWAITING_DRAW' ? 'Only before a deck draw' : 'Needs a King and 2 Resolve',
    },
    QUEEN: {
      disabled:
        !isMyTurn ||
        game.phase !== 'AWAITING_DISCARD' ||
        legalOptions.length < 2 ||
        !hasRank('Q') ||
        myResolve < 1,
      reason: 'Only while choosing a discard',
    },
    JACK: {
      disabled: !isMyTurn || game.phase !== 'AWAITING_DISCARD' || !hasRank('J') || myResolve < 1,
      reason: 'Only after a draw',
    },
  };

  const drawFromDeck = () => {
    if (!canDrawDeck) return;
    tableAudio.draw();
    onAct({ type: 'DRAW_FROM_DECK' });
  };

  const drawFromHand = (targetSeat: number) => {
    if (!targetingHand) return;
    tableAudio.draw();
    if (targetMode === 'KING') {
      onAct({ type: 'PLAY_ABILITY', ability: 'KING', targetSeat });
      setTargetMode(null);
      return;
    }
    onAct({ type: 'DRAW_FROM_HAND', targetSeat });
  };

  const playAbility = (ability: V2AbilityId) => {
    if (abilityState[ability].disabled) return;
    if (ability === 'KING') {
      tableAudio.select();
      setTargetMode('KING');
      return;
    }
    if (ability === 'QUEEN') {
      tableAudio.select();
      setQueenOpen(true);
      return;
    }
    tableAudio.reveal();
    onAct({ type: 'PLAY_ABILITY', ability });
  };

  const onCardClick = (card: Card) => {
    if (showdownChoosing) {
      tableAudio.select();
      setShowdownPick(card.id);
      return;
    }
    if (!isMyTurn) return;
    if (pending?.type === 'MATCH' && pending.options.includes(card.id)) {
      tableAudio.discard();
      onAct({ type: 'CHOOSE_MATCH', cardId: card.id });
      return;
    }
    if (pending?.type === 'DISCARD' && pending.options.includes(card.id)) {
      tableAudio.discard();
      onAct({ type: 'CHOOSE_DISCARD', cardId: card.id });
    }
  };

  const discardDrawn = () => {
    if (!drawnCard || !isMyTurn) return;
    if (pending?.type !== 'DISCARD' || !pending.options.includes(drawnCard.id)) return;
    tableAudio.discard();
    onAct({ type: 'CHOOSE_DISCARD', cardId: drawnCard.id });
  };

  const openClaim = () => {
    if (!canClaim) return;
    setClaimType('KEEP');
    setClaimCardId(hand.find((card) => card.kind !== 'joker')?.id ?? null);
    setClaimOpen(true);
  };

  const submitClaim = () => {
    const cardId = claimType === 'DISCARD_TARGET' ? claimCardId : null;
    if (claimType === 'DISCARD_TARGET' && !cardId) return;
    tableAudio.reveal();
    onAct({
      type: 'DECLARE_CLAIM',
      claimType,
      ...(cardId ? { cardId } : {}),
    });
    setClaimOpen(false);
  };

  const openNegotiation = () => {
    if (!canPropose) return;
    const target = activeOpponents[0]?.seatIndex ?? -1;
    const offered = hand.find((card) => card.kind !== 'joker')?.id ?? '';
    setNegTarget(target);
    setNegOffered(offered);
    setNegRequested('');
    setNegotiationOpen(true);
  };

  const submitNegotiation = () => {
    if (negTarget < 0 || !negOffered || !negRequested) return;
    tableAudio.select();
    onAct({
      type: 'PROPOSE_NEGOTIATION',
      targetSeat: negTarget,
      offeredCardId: negOffered,
      requestedCardId: negRequested,
    });
    setNegotiationOpen(false);
  };

  const respondTo = (proposal: MultiplayerNegotiation, response: 'ACCEPT' | 'DECLINE') => {
    if (response === 'ACCEPT' && !proposal.requestedCard) return;
    onAct({
      type: 'RESPOND_NEGOTIATION',
      proposalId: proposal.proposalId,
      response,
      ...(response === 'ACCEPT' && proposal.requestedCard
        ? { returnCardId: proposal.requestedCard }
        : {}),
    });
  };

  const submitShowdown = () => {
    if (!showdownPick) return;
    tableAudio.reveal();
    onAct({ type: 'SUBMIT_SHOWDOWN_CHOICE', cardId: showdownPick });
    setShowdownPick(null);
  };

  const forfeit = () => {
    if (isGameOver || isOut || isSpectator) return;
    onAct({ type: 'FORFEIT' });
    notify('You have forfeited your seat.');
  };

  const youName = mySeatInfo?.name ?? selfName;

  const turnHint = (): string => {
    if (isGameOver) {
      if (game.endReason === 'DRAW' || game.winnerSeat === null) {
        return 'The table ends without a winner.';
      }
      return game.winnerSeat === mySeat
        ? 'You take the table — well played.'
        : `${winnerSeatInfo?.name ?? 'Another player'} takes the table.`;
    }
    if (showdown) {
      if (isContender) {
        return myShowdownChoice === undefined
          ? 'Choose one card in secret. Nothing is revealed until both finalists submit.'
          : 'Your choice is sealed. Waiting for the other finalist.';
      }
      return 'The Final Showdown is underway. Choices stay sealed until both finalists submit.';
    }
    if (isSpectator) {
      return `Watching ${turnSeat?.name ?? 'the table'} — private hands stay hidden.`;
    }
    if (isOut) return 'You are out. Watch the table play on.';
    if (!isMyTurn) return `${turnSeat?.name ?? 'Another player'} is playing…`;
    switch (game.phase) {
      case 'AWAITING_DRAW':
        return game.deckCount > 0
          ? 'Draw from the deck — or declare a claim / propose an exchange first.'
          : 'The deck is empty — choose an opponent to draw from their hand.';
      case 'AWAITING_TARGET':
        return 'Choose an opponent with cards to draw from their hand.';
      case 'AWAITING_MATCH':
        return 'Your draw matches. Choose a card from your hand to discard as a pair.';
      case 'AWAITING_DISCARD':
        return 'No match. Choose a card to discard.';
      default:
        return 'Read the table.';
    }
  };

  const opponents = game.seats
    .filter((seat) => seat.seatIndex !== mySeat)
    .slice()
    .sort((a, b) => {
      if (mySeat === null || mySeat < 0) return a.seatIndex - b.seatIndex;
      const count = game.seats.length;
      return (
        ((a.seatIndex - mySeat + count) % count) - ((b.seatIndex - mySeat + count) % count)
      );
    });
  const positions = opponentPositions(
    isSpectator ? game.seats.length + 1 : Math.max(game.seats.length, 2),
  );

  const seatFooter = (seat: MultiplayerSeat): ReactNode => {
    const chips: ReactNode[] = [];
    if (seat.isDealer) {
      chips.push(
        <span key="dealer" className={styles.seatChip}>
          Dealer
        </span>,
      );
    }
    if (seat.isActive && !game.phase.startsWith('SHOWDOWN')) {
      chips.push(
        <span key="turn" className={cx(styles.seatChip, styles.chipTurn)}>
          Turn
        </span>,
      );
    }
    if (claim?.seat === seat.seatIndex) {
      chips.push(
        <span key="claim" className={cx(styles.seatChip, styles.chipClaim)}>
          Claim · {CLAIM_LABEL[claim.type]}
        </span>,
      );
    }
    if (game.jokerHolderSeat === seat.seatIndex) {
      chips.push(
        <span key="joker" className={cx(styles.seatChip, styles.chipJoker)}>
          ★ Joker
        </span>,
      );
    }
    if (showdown?.contenders.includes(seat.seatIndex)) {
      chips.push(
        <span key="final" className={cx(styles.seatChip, styles.chipFinal)}>
          Finalist
        </span>,
      );
    }
    if (seat.eliminationReason) {
      chips.push(
        <span key="out" className={styles.seatChip}>
          {seat.eliminationReason === 'FORFEIT'
            ? 'Forfeit'
            : seat.eliminationReason === 'JOKER_TAKEN'
              ? 'Joker taken'
              : seat.eliminationReason === 'ZERO_CARDS'
                ? 'No cards'
                : 'Removed'}
        </span>,
      );
    }
    return chips.length > 0 ? <>{chips}</> : null;
  };

  const claimsOpen = game.negotiations.filter(
    (entry) => entry.status === 'PENDING' || entry.status === 'CONSENTED' || entry.status === 'ACCEPTED',
  );

  const sidePanel = (
    <div className={styles.panelBody}>
      <section className={styles.panelSection} aria-labelledby="claim-heading">
        <h2 className={styles.panelTitle} id="claim-heading">
          The claim
        </h2>
        {claim ? (
          <div className={styles.claimCard}>
            <div className={styles.claimHead}>
              <span className={styles.claimSeat}>{playerName(game.seats, claim.seat)}</span>
              <span className={styles.claimType}>{CLAIM_LABEL[claim.type]}</span>
            </div>
            <p className={styles.claimBody}>
              {claim.seat === mySeat && claim.cardId
                ? `Named card: ${safeCard(claim.cardId) ? cardLabel(safeCard(claim.cardId) as Card) : claim.cardId}.`
                : claim.cardId === null && claim.type === 'DISCARD_TARGET'
                  ? 'The named card stays private until judgment.'
                  : 'Judged when this turn settles.'}
            </p>
            {claim.challengers.length > 0 ? (
              <p className={styles.claimBody}>
                Challenged by{' '}
                {claim.challengers.map((seat) => playerName(game.seats, seat)).join(', ')}.
              </p>
            ) : null}
            {canChallenge ? (
              <Button
                size="sm"
                variant="secondary"
                full
                onClick={() => {
                  tableAudio.reveal();
                  onAct({ type: 'CHALLENGE', ...(claim.claimId ? { claimId: claim.claimId } : {}) });
                }}
              >
                Challenge · 1 Influence
              </Button>
            ) : null}
          </div>
        ) : (
          <p className={styles.panelMuted}>
            {canClaim
              ? 'No claim yet. You may declare one before you draw.'
              : 'No claim is open this turn.'}
          </p>
        )}
        {canClaim ? (
          <Button size="sm" variant="ghost" full iconLeft="star" onClick={openClaim}>
            Declare a claim
          </Button>
        ) : null}
      </section>

      <section className={styles.panelSection} aria-labelledby="exchange-heading">
        <h2 className={styles.panelTitle} id="exchange-heading">
          Exchanges
        </h2>
        {claimsOpen.length === 0 ? (
          <p className={styles.panelMuted}>No exchanges this game yet.</p>
        ) : (
          <ul className={styles.negotiationList}>
            {claimsOpen.map((proposal) => {
              const mine = proposal.fromSeat === mySeat || proposal.toSeat === mySeat;
              return (
                <li key={proposal.proposalId} className={styles.negotiationRow}>
                  <div className={styles.negotiationHead}>
                    <span>
                      {playerName(game.seats, proposal.fromSeat)} →{' '}
                      {playerName(game.seats, proposal.toSeat)}
                    </span>
                    <span className={cx(styles.negStatus, styles[`neg${proposal.status}`])}>
                      {proposal.status === 'CONSENTED'
                        ? 'Agreed'
                        : proposal.status === 'ACCEPTED'
                          ? 'Exchanged'
                          : 'Open'}
                    </span>
                  </div>
                  <p className={styles.negotiationCards}>
                    {mine && proposal.offeredCard && proposal.requestedCard
                      ? `${cardText(proposal.offeredCard)} for ${cardText(proposal.requestedCard)}`
                      : 'Card identities stay private.'}
                  </p>
                  {proposal.status === 'CONSENTED' ? (
                    <p className={styles.panelMuted}>The swap executes after claim judgment.</p>
                  ) : null}
                  {proposal.status === 'PENDING' && proposal.toSeat === mySeat ? (
                    <div className={styles.negotiationActions}>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => respondTo(proposal, 'ACCEPT')}
                      >
                        Accept
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => respondTo(proposal, 'DECLINE')}>
                        Decline
                      </Button>
                    </div>
                  ) : null}
                  {proposal.status === 'PENDING' && proposal.fromSeat === mySeat ? (
                    <p className={styles.panelMuted}>Waiting for their answer.</p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {canPropose ? (
          <Button size="sm" variant="ghost" full iconLeft="shuffle" onClick={openNegotiation}>
            Propose an exchange · 1 Influence
          </Button>
        ) : null}
        {alreadyProposedThisTurn && !claimsOpen.some((entry) => entry.status === 'PENDING') ? (
          <p className={styles.panelMuted}>One proposal per turn.</p>
        ) : null}
      </section>

      {showdown ? (
        <section className={styles.panelSection} aria-labelledby="showdown-heading">
          <h2 className={styles.panelTitle} id="showdown-heading">
            Final Showdown
          </h2>
          <p className={styles.panelMuted}>
            {showdown.contenders
              .map((seat) => playerName(game.seats, seat))
              .join(' vs ')}
          </p>
          {isContender ? (
            <p className={styles.panelMuted}>
              {myShowdownChoice === undefined
                ? 'Your selection is still secret. Pick one card from your hand.'
                : 'Your choice is sealed.'}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className={styles.panelSection} aria-labelledby="log-heading">
        <h2 className={styles.panelTitle} id="log-heading">
          At the table
        </h2>
        {recentEvents.length === 0 ? (
          <p className={styles.panelMuted}>The table is quiet.</p>
        ) : (
          <ul className={styles.logList}>
            {recentEvents.map((line, index) => (
              <li key={`${index}-${line}`} className={styles.logLine}>
                {line}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );

  return (
    <div className={styles.screen}>
      <header className={styles.tableBar}>
        <div className={styles.barLeft}>
          <Link to={backTo} className={styles.backButton} aria-label={backLabel}>
            <Icon name="arrowLeft" size={17} />
          </Link>
          <Brand compact />
          <span className={styles.codeChip}>{tag}</span>
        </div>

        <div className={styles.barCenter}>
          <span className={styles.roundInfo}>
            Round {game.round} <span className={styles.roundDot}>·</span> Turn {game.turnNumber}
            <span className={styles.roundDot}>·</span> {PHASE_LABEL[game.phase] ?? game.phase}
          </span>
          {!isGameOver && turnSeat ? (
            <TurnIndicator
              name={turnSeat.name}
              seconds={Math.max(1, secondsLeft ?? 45)}
              timed={timed}
            />
          ) : null}
        </div>

        <div className={styles.barRight}>
          <span className={styles.previewTag} title={sourceNote}>
            <span className={styles.previewDot} aria-hidden="true" />
            {isSpectator ? 'Watching' : liveLabel}
          </span>
          <IconButton icon="eye" label="Table details" onClick={() => setPanelOpen(true)} />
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

        {!isGameOver && claim ? (
          <div className={styles.claimBanner} role="status">
            <span className={styles.claimBannerSeat}>{playerName(game.seats, claim.seat)}</span>
            <span>claims {CLAIM_LABEL[claim.type].toLowerCase()}</span>
            {claim.challengers.length > 0 ? (
              <span className={styles.claimBannerChallenged}>
                · {claim.challengers.length} challenge{claim.challengers.length === 1 ? '' : 's'}
              </span>
            ) : null}
          </div>
        ) : null}

        {opponents.map((seat, index) => {
          const position = positions[index];
          if (!position) return null;
          const targetable =
            targetingHand && seat.status === 'ACTIVE' && seat.handCount > 0;
          return (
            <Seat
              key={`seat-${seat.seatIndex}`}
              player={toPlayer(seat)}
              isTurn={
                game.phase.startsWith('SHOWDOWN')
                  ? showdown?.contenders.includes(seat.seatIndex) ?? false
                  : seat.isActive
              }
              className={cx(styles.atSeat, position.y > 60 && styles.lowSeat)}
              footer={seatFooter(seat)}
              style={
                {
                  '--seat-x': `${position.x}%`,
                  '--seat-y': `${position.y}%`,
                } as CSSProperties
              }
              {...(targetable ? { onSelect: () => drawFromHand(seat.seatIndex) } : {})}
            />
          );
        })}

        <motion.div
          className={styles.pileArea}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.12, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <Deck count={game.deckCount} onDraw={drawFromDeck} disabled={!canDrawDeck} />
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
              disabled={pending?.type !== 'DISCARD'}
              title={pending?.type === 'DISCARD' ? 'Discard the drawn card' : 'Your drawn card'}
            >
              <PlayingCard card={drawnCard} decorative />
              <span className={styles.drawnLabel}>Drawn</span>
            </button>
          ) : null}
        </motion.div>

        <aside className={styles.sideRail} aria-label="Table details">
          {sidePanel}
        </aside>

        <div className={styles.handDock}>
          <div className={styles.dockBar}>
            {isSpectator ? (
              <div className={styles.youBlock}>
                <span className={styles.spectatorMark} aria-hidden="true">
                  <Icon name="eye" size={18} />
                </span>
                <div className={styles.youText}>
                  <span className={styles.youName}>Spectator</span>
                  <span className={styles.youMeta}>Private hands stay hidden</span>
                </div>
              </div>
            ) : (
              <div className={styles.youBlock}>
                <Avatar
                  name={youName}
                  seed={slugSeed(youName)}
                  size={38}
                  online={connected}
                />
                <div className={styles.youText}>
                  <span className={styles.youName}>
                    {youName}
                    <span className={styles.youChip}>You</span>
                    {game.jokerHolderSeat === mySeat ? (
                      <span className={styles.jokerChip}>★ Joker</span>
                    ) : null}
                  </span>
                  <span className={styles.youMeta}>
                    {hand.length} cards · {isOut ? 'out' : isGameOver ? 'table over' : 'in play'}
                  </span>
                </div>
                <ResourceChips resolve={myResolve} influence={myInfluence} />
              </div>
            )}

            <p className={styles.hint} aria-live="polite">
              {turnHint()}
            </p>

            <div className={styles.dockActions}>
              {pendingProposal ? (
                <Button
                  variant="secondary"
                  size="sm"
                  iconLeft="shuffle"
                  onClick={() => setPanelOpen(true)}
                >
                  Respond
                </Button>
              ) : null}
              {!isGameOver && !isOut && !isSpectator ? (
                <Button variant="ghost" size="sm" onClick={forfeit}>
                  Forfeit
                </Button>
              ) : null}
            </div>
          </div>

          <div className={styles.contextBar} role="toolbar" aria-label="Turn actions">
            {targetMode === 'KING' ? (
              <span className={styles.contextNote}>Choose an opponent to draw from.</span>
            ) : null}
            {showdownChoosing ? (
              <span className={styles.contextNote}>
                Click a card in your hand to seal it for the showdown.
              </span>
            ) : null}
            {isMyTurn && game.phase === 'AWAITING_DRAW' && game.deckCount > 0 ? (
              <Button size="sm" variant="primary" iconLeft="cards" onClick={drawFromDeck}>
                Draw deck
              </Button>
            ) : null}
            {isMyTurn && game.phase === 'AWAITING_TARGET' ? (
              <span className={styles.contextNote}>Choose an opponent's hand.</span>
            ) : null}
            {canClaim ? (
              <Button size="sm" variant="secondary" iconLeft="star" onClick={openClaim}>
                Claim
              </Button>
            ) : null}
            {canPropose ? (
              <Button size="sm" variant="secondary" iconLeft="shuffle" onClick={openNegotiation}>
                Exchange
              </Button>
            ) : null}
            {isMyTurn
              ? (Object.keys(ABILITY_INFO) as V2AbilityId[]).map((ability) => (
                  <Button
                    key={ability}
                    size="sm"
                    variant="quiet"
                    disabled={abilityState[ability].disabled}
                    onClick={() => playAbility(ability)}
                    title={abilityState[ability].reason}
                  >
                    {ABILITY_INFO[ability].title} · {ABILITY_INFO[ability].cost}
                  </Button>
                ))
              : null}
            {!isGameOver && !isSpectator && !isOut && game.phase === 'AWAITING_DISCARD' ? (
              <span className={styles.contextNote}>Choose a discard option from your hand.</span>
            ) : null}
          </div>

          {!isSpectator ? (
            <HandFan
              cards={hand}
              selectedIds={highlightedIds}
              flippedIds={[]}
              onSelect={onCardClick}
              disabled={!canSelectHand}
            />
          ) : (
            <div className={styles.spectatorStrip}>
              <span className={styles.previewDot} aria-hidden="true" />
              You are watching seat by seat. Hands, resources and sealed choices remain private.
            </div>
          )}
        </div>
      </main>

      <Dialog
        open={panelOpen}
        onClose={() => setPanelOpen(false)}
        eyebrow="Live table"
        title="Claims & exchanges"
        wide
      >
        {sidePanel}
      </Dialog>

      <Dialog
        open={claimOpen}
        onClose={() => setClaimOpen(false)}
        eyebrow="Before you draw"
        title="Declare a claim"
        footer={
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setClaimOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={submitClaim}
              disabled={claimType === 'DISCARD_TARGET' && !claimCardId}
            >
              Declare · 1 Influence
            </Button>
          </div>
        }
      >
        <p className={styles.dialogLede}>
          A claim is judged when the turn settles. A truthful claim restores 1 Resolve; a false one
          costs 1 Influence. Challengers also pay 1 Influence.
        </p>
        <div className={styles.optionList}>
          {CLAIM_OPTIONS.map((option) => (
            <button
              key={option.type}
              type="button"
              className={cx(
                styles.optionCard,
                claimType === option.type && styles.optionActive,
              )}
              onClick={() => setClaimType(option.type)}
              aria-pressed={claimType === option.type}
            >
              <span className={styles.optionTitle}>{option.title}</span>
              <span className={styles.optionBody}>{option.body}</span>
            </button>
          ))}
        </div>
        {claimType === 'DISCARD_TARGET' ? (
          <div className={styles.miniGrid}>
            {hand
              .filter((card) => card.kind !== 'joker')
              .map((card) => (
                <button
                  key={card.id}
                  type="button"
                  className={cx(
                    styles.miniCardButton,
                    claimCardId === card.id && styles.miniCardActive,
                  )}
                  onClick={() => setClaimCardId(card.id)}
                  aria-pressed={claimCardId === card.id}
                >
                  {shortLabel(card)}
                </button>
              ))}
            {hand.every((card) => card.kind === 'joker') ? (
              <p className={styles.panelMuted}>No card can be named from this hand.</p>
            ) : null}
          </div>
        ) : null}
      </Dialog>

      <Dialog
        open={negotiationOpen}
        onClose={() => setNegotiationOpen(false)}
        eyebrow="Private proposal"
        title="Offer an exchange"
        footer={
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setNegotiationOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={submitNegotiation}
              disabled={negTarget < 0 || !negOffered || !negRequested}
            >
              Propose · 1 Influence
            </Button>
          </div>
        }
      >
        <p className={styles.dialogLede}>
          Name one card of yours and one card you want from an opponent. The proposal stays private;
          its cost is never refunded. An accepted swap executes after claim judgment.
        </p>
        <div className={styles.formGrid}>
          <label className={styles.selectLabel}>
            <span>Target</span>
            <select
              value={negTarget}
              onChange={(event) => setNegTarget(Number(event.target.value))}
            >
              <option value={-1}>Choose an opponent</option>
              {activeOpponents.map((seat) => (
                <option key={seat.seatIndex} value={seat.seatIndex}>
                  {seat.name}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.selectLabel}>
            <span>You offer</span>
            <select value={negOffered} onChange={(event) => setNegOffered(event.target.value)}>
              <option value="">Choose one of your cards</option>
              {hand
                .filter((card) => card.kind !== 'joker')
                .map((card) => (
                  <option key={card.id} value={card.id}>
                    {cardLabel(card)}
                  </option>
                ))}
            </select>
          </label>
          <label className={styles.selectLabel}>
            <span>You request</span>
            <select
              value={negRequested}
              onChange={(event) => setNegRequested(event.target.value)}
            >
              <option value="">Name the exact card you want</option>
              {DECK.filter((card) => card.kind !== 'joker').map((card) => (
                <option key={card.id} value={card.id}>
                  {cardLabel(card)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className={styles.dialogHint}>
          The server verifies the named card is in the target's hand. A wrong name is rejected
          without revealing the hand.
        </p>
      </Dialog>

      <Dialog
        open={queenOpen}
        onClose={() => setQueenOpen(false)}
        eyebrow="Queen"
        title="Protect a discard option"
      >
        <p className={styles.dialogLede}>
          The Queen removes one offered discard from this choice. The card stays in your hand.
        </p>
        <div className={styles.miniGrid}>
          {legalOptions.map((cardId) => {
            const card = safeCard(cardId);
            if (!card) return null;
            return (
              <button
                key={cardId}
                type="button"
                className={styles.miniCardButton}
                onClick={() => {
                  tableAudio.select();
                  onAct({ type: 'PLAY_ABILITY', ability: 'QUEEN', targetCard: cardId });
                  setQueenOpen(false);
                }}
              >
                {shortLabel(card)}
              </button>
            );
          })}
        </div>
      </Dialog>

      <Dialog
        open={showdownPick !== null}
        onClose={() => setShowdownPick(null)}
        eyebrow="Final Showdown"
        title="Seal your choice"
        footer={
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setShowdownPick(null)}>
              Cancel
            </Button>
            <Button onClick={submitShowdown} disabled={!showdownPick}>
              Seal choice
            </Button>
          </div>
        }
      >
        <p className={styles.dialogLede}>
          Both finalists choose in secret. Neither choice is revealed until both have submitted.
          Higher rank wins; ties go to the Joker holder.
        </p>
        {showdownPick ? (
          <div className={styles.showdownChoice}>
            {safeCard(showdownPick) ? (
              <div className={styles.showdownCard}>
                <PlayingCard card={safeCard(showdownPick) as Card} decorative />
              </div>
            ) : null}
            <span>{safeCard(showdownPick) ? cardLabel(safeCard(showdownPick) as Card) : showdownPick}</span>
          </div>
        ) : null}
      </Dialog>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />

      <AnimatePresence>
        {isGameOver ? (
          <motion.div
            className={styles.resultOverlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.section
              className={styles.resultPanel}
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
              aria-label="Table result"
            >
              <p className={styles.resultEyebrow}>
                {END_LABEL[game.endReason ?? ''] ?? 'The table ends'}
              </p>
              <h2 className={styles.resultTitle}>
                {game.endReason === 'DRAW' || game.winnerSeat === null
                  ? 'The table draws'
                  : game.winnerSeat === mySeat
                    ? 'You take the table'
                    : `${winnerSeatInfo?.name ?? 'Another player'} takes the table`}
              </h2>
              <p className={styles.resultBody}>
                {game.endReason === 'DRAW'
                  ? 'No seat can claim the Joker. The game ends without a winner.'
                  : game.winnerSeat === null
                    ? 'The table ends without a winner.'
                    : `${winnerSeatInfo?.name ?? 'The winner'} holds the Joker at the last.`}
              </p>

              {game.revealedHands && game.revealedHands.length > 0 ? (
                <div className={styles.revealGrid}>
                  {game.revealedHands.map((entry) => {
                    const cards = sortHand(entry.hand.map((id) => cardById(id)));
                    return (
                      <div key={entry.seat} className={styles.revealRow}>
                        <div className={styles.revealHead}>
                          <span>{playerName(game.seats, entry.seat)}</span>
                          <span className={styles.revealStatus}>
                            {entry.status.toLowerCase()}
                            {entry.seat === game.winnerSeat ? ' · winner' : ''}
                          </span>
                        </div>
                        <div className={styles.revealHand}>
                          {cards.map((card) => (
                            <span key={card.id} className={styles.revealCard}>
                              <PlayingCard card={card} decorative />
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              {game.jokerCustody && game.jokerCustody.length > 0 ? (
                <div className={styles.custody}>
                  <h3 className={styles.panelTitle}>Joker custody</h3>
                  <ol className={styles.custodyList}>
                    {game.jokerCustody.map((entry) => (
                      <li key={entry.seq}>
                        <span className={styles.custodySeat}>
                          {entry.fromSeat === null
                            ? 'The deck'
                            : playerName(game.seats, entry.fromSeat)}
                        </span>
                        <span aria-hidden="true">→</span>
                        <span className={styles.custodySeat}>
                          {entry.toSeat === null
                            ? 'No one'
                            : playerName(game.seats, entry.toSeat)}
                        </span>
                        <span className={styles.custodyReason}>
                          {entry.reason.toLowerCase()} · turn {entry.turnNumber}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ) : null}

              <div className={styles.resultActions}>
                {onRestart ? (
                  <Button size="lg" onClick={onRestart}>
                    Play again
                  </Button>
                ) : null}
                <Link to={leaveTo} className={styles.resultLink}>
                  <Button variant="secondary" size="lg">
                    {onRestart ? 'Leave' : 'Leave the table'}
                  </Button>
                </Link>
              </div>
            </motion.section>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
