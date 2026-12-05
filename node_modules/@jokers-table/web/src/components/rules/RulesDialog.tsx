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
    body: 'Three to eight players. Five cards each from a shuffled fifty-three card deck. No pairs are removed for you.',
  },
  {
    title: 'The turn',
    body: 'Draw from the central deck. When it is empty, choose a hand and draw a random card from it. Match a rank, or discard one card.',
  },
  {
    title: 'The Joker',
    body: 'The Joker cannot be discarded. If you draw it from another player, that player is out — and the Joker is yours.',
  },
  {
    title: 'The last hand',
    body: 'Reach zero cards and you are eliminated. The last player standing must be holding the Joker.',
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
