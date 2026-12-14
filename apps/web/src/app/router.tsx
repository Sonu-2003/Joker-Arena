import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
  type ReactNode,
} from 'react';

export type Route =
  | { name: 'landing' }
  | { name: 'create' }
  | { name: 'join' }
  | { name: 'lobby'; code: string }
  | { name: 'table'; code: string }
  | { name: 'singlePlayer'; config: { playerCount: number; humanSeat: number } }
  | { name: 'notFound' };

export function parseRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/';

  if (path === '/') return { name: 'landing' };
  if (path === '/create') return { name: 'create' };
  if (path === '/join') return { name: 'join' };
  if (path === '/single-player') return { name: 'singlePlayer', config: { playerCount: 4, humanSeat: 0 } };

  const lobby = /^\/lobby\/([a-zA-Z0-9]{1,12})$/.exec(path);
  if (lobby?.[1]) return { name: 'lobby', code: lobby[1].toUpperCase() };

  const table = /^\/table\/([a-zA-Z0-9]{1,12})$/.exec(path);
  if (table?.[1]) return { name: 'table', code: table[1].toUpperCase() };

  return { name: 'notFound' };
}

type RouterContextValue = {
  route: Route;
  navigate: (to: string, options?: { replace?: boolean }) => void;
};

const RouterContext = createContext<RouterContextValue | null>(null);

export function RouterProvider({ children }: { children: ReactNode }) {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    if (options?.replace) {
      window.history.replaceState(null, '', to);
    } else {
      window.history.pushState(null, '', to);
    }
    setPathname(window.location.pathname);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  const route = useMemo(() => parseRoute(pathname), [pathname]);
  const value = useMemo(() => ({ route, navigate }), [route, navigate]);

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterContextValue {
  const value = useContext(RouterContext);
  if (!value) throw new Error('useRouter must be used inside RouterProvider');
  return value;
}

type LinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  to: string;
  children: ReactNode;
};

export function Link({ to, children, onClick, ...rest }: LinkProps) {
  const { navigate } = useRouter();

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    navigate(to);
  };

  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}
