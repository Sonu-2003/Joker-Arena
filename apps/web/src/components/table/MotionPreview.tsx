import { useEffect, useRef } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Icon, type IconName } from '../ui/Icon';
import { IconButton } from '../ui/Button';
import { cx } from '../../lib/cx';
import styles from './MotionPreview.module.css';

type Action = {
  id: string;
  title: string;
  description: string;
  icon: IconName;
  onRun: () => void;
  enabled: boolean;
};

type MotionPreviewProps = {
  open: boolean;
  onClose: () => void;
  onDeal: () => void;
  onDraw: () => void;
  onFlip: () => void;
  onDiscard: () => void;
  onReveal: () => void;
  canDraw: boolean;
  canFlip: boolean;
  canDiscard: boolean;
  canReveal: boolean;
  busy: boolean;
};

export function MotionPreview({
  open,
  onClose,
  onDeal,
  onDraw,
  onFlip,
  onDiscard,
  onReveal,
  canDraw,
  canFlip,
  canDiscard,
  canReveal,
  busy,
}: MotionPreviewProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const actions: Action[] = [
    {
      id: 'deal',
      title: 'Deal again',
      description: 'Replay the opening deal into your hand.',
      icon: 'shuffle',
      onRun: onDeal,
      enabled: true,
    },
    {
      id: 'draw',
      title: 'Draw a card',
      description: 'Lift a card from the deck and add it to your hand.',
      icon: 'cards',
      onRun: onDraw,
      enabled: canDraw && !busy,
    },
    {
      id: 'flip',
      title: 'Flip a card',
      description: 'Turn the selected card face down or face up.',
      icon: 'eye',
      onRun: onFlip,
      enabled: canFlip && !busy,
    },
    {
      id: 'discard',
      title: 'Discard a pair',
      description: 'Send two matching ranks to the discard pile.',
      icon: 'sparkles',
      onRun: onDiscard,
      enabled: canDiscard && !busy,
    },
    {
      id: 'reveal',
      title: 'Reveal the Joker',
      description: 'Stage the spotlight reveal of the wild card.',
      icon: 'star',
      onRun: onReveal,
      enabled: canReveal && !busy,
    },
  ];

  return (
    <AnimatePresence>
      {open ? (
        <div className={styles.layer}>
          <motion.button
            type="button"
            className={styles.scrim}
            onClick={onClose}
            aria-label="Close motion rehearsal"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
          />
          <motion.aside
            className={styles.drawer}
            role="dialog"
            aria-modal="true"
            aria-labelledby="rehearsal-title"
            initial={{ x: 48, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 48, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 320, damping: 32 }}
          >
            <header className={styles.head}>
              <div>
                <p className={styles.eyebrow}>UI preview only</p>
                <h2 className={styles.title} id="rehearsal-title">
                  Motion rehearsal
                </h2>
              </div>
              <IconButton ref={closeRef} icon="close" label="Close" onClick={onClose} />
            </header>

            <p className={styles.lede}>
              Stage the table&apos;s animations on demand. Nothing here simulates a turn, applies a
              rule, or contacts another player.
            </p>

            <div className={styles.list}>
              {actions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  className={cx(styles.action, !action.enabled && styles.disabled)}
                  onClick={action.onRun}
                  disabled={!action.enabled}
                >
                  <span className={styles.actionIcon} aria-hidden="true">
                    <Icon name={action.icon} size={17} />
                  </span>
                  <span className={styles.actionText}>
                    <span className={styles.actionTitle}>{action.title}</span>
                    <span className={styles.actionBody}>{action.description}</span>
                  </span>
                  <Icon name="chevronRight" size={15} className={styles.actionArrow} />
                </button>
              ))}
            </div>

            <footer className={styles.foot}>
              <span className={styles.footMark} aria-hidden="true">
                ★
              </span>
              <p>
                Actions are disabled when the move would not make sense on the current mock hand.
              </p>
            </footer>
          </motion.aside>
        </div>
      ) : null}
    </AnimatePresence>
  );
}
