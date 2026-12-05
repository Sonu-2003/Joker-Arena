import { useState } from 'react';
import { Link, useRouter } from '../../app/router';
import { Button, IconButton } from '../ui/Button';
import { Brand } from '../brand/Brand';
import { RulesDialog } from '../rules/RulesDialog';
import { SettingsDialog } from '../settings/SettingsDialog';
import styles from './AppHeader.module.css';

export function AppHeader() {
  const { route } = useRouter();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);

  const showCreate = route.name === 'landing';

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.left}>
          <Brand compact />
          <span className={styles.previewChip} title="Mock data only. No game service is connected.">
            <span className={styles.previewDot} aria-hidden="true" />
            Preview
          </span>
        </div>

        <nav className={styles.nav} aria-label="Primary">
          <Button variant="quiet" size="sm" className={styles.rulesButton} onClick={() => setRulesOpen(true)}>
            How to play
          </Button>
          {showCreate ? (
            <Link to="/create" className={styles.createLink}>
              Create a room
            </Link>
          ) : null}
          <IconButton
            icon="settings"
            label="Settings"
            variant="outline"
            size="sm"
            onClick={() => setSettingsOpen(true)}
          />
        </nav>
      </div>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <RulesDialog open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </header>
  );
}
