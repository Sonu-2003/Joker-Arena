import { useId, type CSSProperties } from 'react';
import { cx } from '../../lib/cx';
import styles from './Slider.module.css';

type SliderProps = {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  formatValue?: (value: number) => string;
  hint?: string;
  disabled?: boolean;
  className?: string;
};

export function Slider({
  label,
  value,
  min = -60,
  max = 0,
  step = 1,
  onChange,
  formatValue,
  hint,
  disabled = false,
  className,
}: SliderProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const percent = ((value - min) / (max - min)) * 100;
  const style = { '--pct': `${percent}%` } as CSSProperties;
  const display = formatValue ? formatValue(value) : String(value);

  return (
    <div className={cx(styles.wrap, disabled && styles.disabled, className)}>
      <div className={styles.head}>
        <label className={styles.label} htmlFor={id}>
          {label}
        </label>
        <span className={styles.value}>{display}</span>
      </div>
      <input
        id={id}
        className={styles.range}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        style={style}
        aria-describedby={hintId}
        aria-valuetext={display}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {hint ? (
        <p className={styles.hint} id={hintId}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}
