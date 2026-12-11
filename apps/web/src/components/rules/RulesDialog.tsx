import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import styles from './RulesDialog.module.css';

type RulesDialogProps = {
  open: boolean;
  onClose: () => void;
};

const STEPS = [
  {
    title: 'The deal',
    body: 'Four to eight players. Five cards each from a shuffled fifty-three card deck. Every seat begins with 2 Resolve and 3 Influence.',
  },
  {
    title: 'The turn',
    body: 'Draw from the central deck; once it is empty, name an opponent and draw a random card from their hand. Match a rank to discard a pair, or discard one card.',
  },
  {
    title: 'The Joker',
    body: 'The Joker cannot be discarded. Drawing it from a hand takes that player out, and the Joker becomes yours. The holder is only shown to the holder.',
  },
  {
    title: 'Claims and challenges',
    body: 'Before you draw, spend 1 Influence to claim you will keep the drawn card or discard it. Anyone may spend 1 Influence to challenge. A true claim restores Resolve; a false claim costs Influence.',
  },
  {
    title: 'Negotiation',
    body: 'Before you draw, spend 1 Influence to propose a one-for-one exchange. Your target may accept or decline privately. Accepted swaps execute after claim judgment.',
  },
  {
    title: 'Abilities',
    body: 'Spend Resolve to play a court card from your hand: Ace cancels a match, King redirects a draw, Queen protects a discard option, Jack keeps the drawn card.',
  },
  {
    title: 'The last hand',
    body: 'Reach zero cards and you are eliminated. One survivor holding the Joker wins; two survivors enter the secret Final Showdown. A showdown tie ends in a draw.',
  },
];

export function RulesDialog({ open, onClose }: RulesDialogProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      eyebrow="The house rules"
      title="How to play"
      footer={<Button onClick={onClose}>Understood</Button>}
    >
      <p className={styles.lede}>
        A small game of hidden hands. The rules take a minute; the read on who holds the Joker takes
        the evening.
      </p>

      <ol className={styles.steps}>
        {STEPS.map((step, index) => (
          <li key={step.title} className={styles.step}>
            <span className={styles.number}>{String(index + 1).padStart(2, '0')}</span>
            <div>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              <p className={styles.stepBody}>{step.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className={styles.callout}>
        <span className={styles.calloutMark} aria-hidden="true">
          ★
        </span>
        <div>
          <p className={styles.calloutTitle}>The inversion</p>
          <p className={styles.calloutBody}>
            Shedding your last card does not win the game — it removes you from it. The Joker is the
            only card that keeps you at the table.
          </p>
        </div>
      </div>
    </Dialog>
  );
}
