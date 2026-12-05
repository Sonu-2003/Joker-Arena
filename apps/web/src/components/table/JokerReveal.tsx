import { useEffect, useRef } from 'react';
import { motion } from 'motion/react';
import { JOKER } from '../../game/cards';
import { PlayingCard } from '../cards/PlayingCard';
import { Button, IconButton } from '../ui/Button';
import styles from './JokerReveal.module.css';

type JokerRevealProps = {
  onClose: () => void;
};

export function JokerReveal({ onClose }: JokerRevealProps) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <motion.div
      className={styles.layer}
      role="dialog"
      aria-modal="true"
      aria-labelledby="joker-reveal-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.3 }}
    >
      <div className={styles.backdrop} aria-hidden="true" />
      <div className={styles.rays} aria-hidden="true" />
      <div className={styles.shockwave} aria-hidden="true" />

      <IconButton
        ref={closeRef}
        icon="close"
        label="Close reveal"
        size="lg"
        className={styles.close}
        onClick={onClose}
      />

      <div className={styles.content}>
        <div className={styles.cardStage}>
          <motion.div
            className={styles.card}
            initial={{ rotateY: -78, scale: 0.84, y: 26, opacity: 0 }}
            animate={{ rotateY: 0, scale: 1, y: 0, opacity: 1 }}
            transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1], delay: 0.08 }}
          >
            <PlayingCard card={JOKER} decorative />
          </motion.div>
          <div className={styles.sparks} aria-hidden="true">
            {Array.from({ length: 14 }, (_, index) => (
              <span
                key={index}
                className={styles.spark}
                style={{
                  left: `${12 + ((index * 37) % 76)}%`,
                  top: `${16 + ((index * 53) % 68)}%`,
                  animationDelay: `${index * 0.17}s`,
                  animationDuration: `${2.4 + (index % 4) * 0.5}s`,
                }}
              />
            ))}
          </div>
        </div>

        <motion.div
          className={styles.copy}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.42 }}
        >
          <p className={styles.eyebrow}>The wild card</p>
          <h1 className={styles.title} id="joker-reveal-title">
            The Joker
          </h1>
          <p className={styles.body}>
            It cannot be discarded. The wild card decides who keeps their seat — and the table will
            remember who held it last.
          </p>
          <p className={styles.note}>Preview animation. No outcome is being declared.</p>
          <Button size="lg" onClick={onClose}>
            Return to the table
          </Button>
        </motion.div>
      </div>
    </motion.div>
  );
}
