import { tableAudio } from '../../audio/engine';
import { formatDb } from '../../lib/table';
import { useProfile } from '../../state/profile';
import { useSettings, type MotionMode } from '../../state/settings';
import { useToast } from '../../state/toast';
import { Button } from '../ui/Button';
import { Dialog } from '../ui/Dialog';
import { Segmented } from '../ui/Segmented';
import { Slider } from '../ui/Slider';
import { Switch } from '../ui/Switch';
import styles from './SettingsDialog.module.css';

const MOTION_OPTIONS: ReadonlyArray<{ value: MotionMode; label: string; hint: string }> = [
  { value: 'system', label: 'System', hint: 'Follow device' },
  { value: 'on', label: 'Reduced', hint: 'Calm motion' },
  { value: 'off', label: 'Full', hint: 'All effects' },
];

const TEXT_OPTIONS = [
  { value: 0.9, label: 'Compact', hint: '90%' },
  { value: 1, label: 'Default', hint: '100%' },
  { value: 1.1, label: 'Large', hint: '110%' },
  { value: 1.2, label: 'Largest', hint: '120%' },
] as const;

type SettingsDialogProps = {
  open: boolean;
  onClose: () => void;
};

export function SettingsDialog({ open, onClose }: SettingsDialogProps) {
  const { settings, update, reset } = useSettings();
  const { profile } = useProfile();
  const { notify } = useToast();

  const playTest = async () => {
    await tableAudio.unlock();
    tableAudio.testTone();
    notify('Test tone played at the current master level.');
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      eyebrow={`${profile.name}'s preferences`}
      title="Settings"
      footer={
        <>
          <Button variant="quiet" size="sm" onClick={() => { reset(); notify('Preferences restored to defaults.'); }}>
            Restore defaults
          </Button>
          <Button onClick={onClose}>Done</Button>
        </>
      }
    >
      <p className={styles.lede}>
        Every sound is synthesised in the browser. Preferences are stored on this device only.
      </p>

      <div className={styles.grid}>
        <section className={styles.section} aria-labelledby="settings-sound">
          <div className={styles.sectionHead}>
            <h3 className={styles.sectionTitle} id="settings-sound">
              Sound
            </h3>
            <button type="button" className={styles.testButton} onClick={playTest}>
              Play test tone
            </button>
          </div>

          <Slider
            label="Master"
            value={settings.masterDb}
            min={-60}
            max={0}
            step={1}
            onChange={(masterDb) => update({ masterDb })}
            formatValue={formatDb}
            hint="Applies to every bus. Mute overrides this level."
            disabled={settings.muted}
          />
          <Slider
            label="Music & room tone"
            value={settings.musicDb}
            min={-60}
            max={0}
            step={1}
            onChange={(musicDb) => update({ musicDb })}
            formatValue={formatDb}
          />
          <Slider
            label="Card effects"
            value={settings.effectsDb}
            min={-60}
            max={0}
            step={1}
            onChange={(effectsDb) => update({ effectsDb })}
            formatValue={formatDb}
          />
          <Slider
            label="Voice"
            value={settings.voiceDb}
            min={-60}
            max={0}
            step={1}
            onChange={(voiceDb) => update({ voiceDb })}
            formatValue={formatDb}
            hint="Reserved for the future voice channel."
          />

          <div className={styles.switches}>
            <Switch
              label="Mute everything"
              checked={settings.muted}
              onChange={(muted) => update({ muted })}
              hint="Silences the table without losing your levels."
            />
            <Switch
              label="Room tone"
              checked={settings.roomTone}
              onChange={(roomTone) => update({ roomTone })}
              hint="A low, warm ambience under the table. Starts after your next tap."
            />
          </div>
        </section>

        <section className={styles.section} aria-labelledby="settings-motion">
          <h3 className={styles.sectionTitle} id="settings-motion">
            Motion & comfort
          </h3>

          <Segmented
            label="Motion"
            value={settings.reducedMotion}
            options={MOTION_OPTIONS}
            onChange={(reducedMotion) => update({ reducedMotion })}
          />

          <div className={styles.switches}>
            <Switch
              label="Ambient motes"
              checked={settings.particles}
              onChange={(particles) => update({ particles })}
              hint="Dust in the light above the table."
            />
            <Switch
              label="Impact feedback"
              checked={settings.screenShake}
              onChange={(screenShake) => update({ screenShake })}
              hint="Very small camera settle on heavy card moments."
            />
            <Switch
              label="High contrast"
              checked={settings.highContrast}
              onChange={(highContrast) => update({ highContrast })}
              hint="Strengthens borders and secondary text."
            />
          </div>

          <Segmented
            label="Text size"
            value={settings.textScale}
            options={TEXT_OPTIONS}
            onChange={(textScale) => update({ textScale })}
          />
        </section>
      </div>

      <div className={styles.note}>
        <span className={styles.noteMark} aria-hidden="true">
          ★
        </span>
        <p>
          This is a frontend preview. Settings affect presentation and sound only — no game rules or
          network features are running.
        </p>
      </div>
    </Dialog>
  );
}
