import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useReducedMotion } from 'motion/react';
import { tableAudio } from '../audio/engine';
import { readStorage, writeStorage } from '../lib/storage';

export type MotionMode = 'system' | 'on' | 'off';

export type Settings = {
  masterDb: number;
  musicDb: number;
  effectsDb: number;
  voiceDb: number;
  muted: boolean;
  roomTone: boolean;
  reducedMotion: MotionMode;
  particles: boolean;
  screenShake: boolean;
  textScale: number;
  highContrast: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  masterDb: -3,
  musicDb: -18,
  effectsDb: -9,
  voiceDb: -6,
  muted: false,
  roomTone: false,
  reducedMotion: 'system',
  particles: true,
  screenShake: true,
  textScale: 1,
  highContrast: false,
};

const STORAGE_KEY = 'jokers-table.settings.v1';

type SettingsContextValue = {
  settings: Settings;
  update: (patch: Partial<Settings>) => void;
  reset: () => void;
};

const SettingsContext = createContext<SettingsContextValue | null>(null);

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(() =>
    readStorage<Settings>(STORAGE_KEY, DEFAULT_SETTINGS),
  );

  useEffect(() => {
    writeStorage(STORAGE_KEY, settings);
    const root = document.documentElement;
    root.dataset.motion =
      settings.reducedMotion === 'on'
        ? 'reduced'
        : settings.reducedMotion === 'off'
          ? 'full'
          : 'system';
    root.dataset.contrast = settings.highContrast ? 'high' : 'normal';
    root.dataset.particles = settings.particles ? 'on' : 'off';
    root.style.setProperty('--text-scale', String(settings.textScale));
    tableAudio.configure({
      masterDb: settings.masterDb,
      musicDb: settings.musicDb,
      effectsDb: settings.effectsDb,
      voiceDb: settings.voiceDb,
      muted: settings.muted,
      roomTone: settings.roomTone,
    });
  }, [settings]);

  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((current) => ({ ...current, ...patch }));
  }, []);

  const reset = useCallback(() => {
    setSettings(DEFAULT_SETTINGS);
  }, []);

  const value = useMemo(() => ({ settings, update, reset }), [settings, update, reset]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}

export function useSettings(): SettingsContextValue {
  const value = useContext(SettingsContext);
  if (!value) throw new Error('useSettings must be used inside SettingsProvider');
  return value;
}

export function useAppReducedMotion(): boolean {
  const systemReduced = useReducedMotion();
  const { settings } = useSettings();
  if (settings.reducedMotion === 'on') return true;
  if (settings.reducedMotion === 'off') return false;
  return Boolean(systemReduced);
}
