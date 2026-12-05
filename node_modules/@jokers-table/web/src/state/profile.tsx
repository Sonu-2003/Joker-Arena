import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { readStorage, writeStorage } from '../lib/storage';

export type Profile = {
  name: string;
  sigilSeed: string;
};

const STORAGE_KEY = 'jokers-table.profile.v1';

export const DEFAULT_PROFILE: Profile = {
  name: 'Guest',
  sigilSeed: 'house-ember',
};

type ProfileContextValue = {
  profile: Profile;
  update: (patch: Partial<Profile>) => void;
};

const ProfileContext = createContext<ProfileContextValue | null>(null);

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile>(() =>
    readStorage<Profile>(STORAGE_KEY, DEFAULT_PROFILE),
  );

  const update = useCallback((patch: Partial<Profile>) => {
    setProfile((current) => {
      const next = { ...current, ...patch };
      writeStorage(STORAGE_KEY, next);
      return next;
    });
  }, []);

  const value = useMemo(() => ({ profile, update }), [profile, update]);

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const value = useContext(ProfileContext);
  if (!value) throw new Error('useProfile must be used inside ProfileProvider');
  return value;
}
