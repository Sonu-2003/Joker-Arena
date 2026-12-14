import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { RouterProvider, useRouter, type Route } from './app/router';
import { AppHeader } from './components/layout/AppHeader';
import { Atmosphere } from './components/atmosphere/Atmosphere';
import { CreateRoomScreen } from './screens/CreateRoomScreen';
import { JoinRoomScreen } from './screens/JoinRoomScreen';
import { LandingScreen } from './screens/LandingScreen';
import { LobbyScreen } from './screens/LobbyScreen';
import { NotFoundScreen } from './screens/NotFoundScreen';
import { SinglePlayerTableScreen } from './screens/SinglePlayerTableScreen';
import { TableScreen } from './screens/TableScreen';
import { ProfileProvider } from './state/profile';
import { SettingsProvider, useAppReducedMotion } from './state/settings';
import { MultiplayerProvider } from './state/multiplayer';
import { ToastProvider } from './state/toast';
import { tableAudio } from './audio/engine';
import { cx } from './lib/cx';
import styles from './App.module.css';

function screenKey(route: Route): string {
  switch (route.name) {
    case 'landing':
      return 'landing';
    case 'create':
      return 'create';
    case 'join':
      return 'join';
    case 'lobby':
      return `lobby-${route.code}`;
    case 'table':
      return `table-${route.code}`;
    case 'singlePlayer':
      return 'single-player';
    case 'notFound':
      return 'not-found';
  }
}

function routeTitle(route: Route): string {
  switch (route.name) {
    case 'landing':
      return "Joker's Table — A private card salon";
    case 'create':
      return "Create a room · Joker's Table";
    case 'join':
      return "Join a table · Joker's Table";
    case 'lobby':
      return `Lobby ${route.code} · Joker's Table`;
    case 'table':
      return `Table ${route.code} · Joker's Table`;
    case 'singlePlayer':
      return "Single-player table · Joker's Table";
    case 'notFound':
      return "Not found · Joker's Table";
  }
}

function renderScreen(route: Route) {
  switch (route.name) {
    case 'landing':
      return <LandingScreen />;
    case 'create':
      return <CreateRoomScreen />;
    case 'join':
      return <JoinRoomScreen />;
    case 'lobby':
      return <LobbyScreen code={route.code} />;
    case 'table':
      return <TableScreen code={route.code} />;
    case 'singlePlayer':
      return <SinglePlayerTableScreen config={route.config} />;
    case 'notFound':
      return <NotFoundScreen />;
  }
}

function Shell() {
  const { route } = useRouter();
  const reduced = useAppReducedMotion();
  const isTable = route.name === 'table' || route.name === 'singlePlayer';
  const key = screenKey(route);

  useEffect(() => {
    document.title = routeTitle(route);
  }, [route]);

  useEffect(() => {
    const unlock = () => {
      void tableAudio.unlock();
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  return (
    <div className={styles.app}>
      <Atmosphere variant={isTable ? 'table' : route.name === 'landing' ? 'landing' : 'room'} />
      {!isTable ? <AppHeader /> : null}

      <AnimatePresence mode="wait" initial={false}>
        <motion.main
          key={key}
          className={cx(styles.main, isTable && styles.tableMain)}
          initial={reduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduced ? { opacity: 0 } : { opacity: 0, y: -8 }}
          transition={{ duration: reduced ? 0 : 0.28, ease: [0.2, 0.8, 0.2, 1] }}
        >
          {renderScreen(route)}
        </motion.main>
      </AnimatePresence>
    </div>
  );
}

export function App() {
  return (
    <SettingsProvider>
      <ProfileProvider>
        <MultiplayerProvider>
          <ToastProvider>
            <RouterProvider>
              <Shell />
            </RouterProvider>
          </ToastProvider>
        </MultiplayerProvider>
      </ProfileProvider>
    </SettingsProvider>
  );
}
