import type { SVGProps } from 'react';

export type IconName =
  | 'settings'
  | 'help'
  | 'volume'
  | 'mute'
  | 'mic'
  | 'micOff'
  | 'copy'
  | 'check'
  | 'close'
  | 'arrowLeft'
  | 'users'
  | 'crown'
  | 'wifiOff'
  | 'sparkles'
  | 'chevronRight'
  | 'play'
  | 'cards'
  | 'lock'
  | 'timer'
  | 'star'
  | 'eye'
  | 'eyeOff'
  | 'shuffle';

type IconProps = SVGProps<SVGSVGElement> & {
  name: IconName;
  size?: number;
};

export function Icon({ name, size = 20, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      {...rest}
    >
      {name === 'settings' && (
        <>
          <path d="M4 6h6M14 6h6M4 12h10M18 12h2M4 18h3M11 18h9" />
          <circle cx="12" cy="6" r="2" />
          <circle cx="16" cy="12" r="2" />
          <circle cx="9" cy="18" r="2" />
        </>
      )}
      {name === 'help' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M9.4 9.1a2.7 2.7 0 0 1 5.2 1c0 1.8-2.6 2.2-2.6 4" />
          <path d="M12 17.2h.01" />
        </>
      )}
      {name === 'volume' && (
        <>
          <path d="M4 9.5v5h3.6l4.4 3.8V5.7L7.6 9.5H4Z" />
          <path d="M15.4 8.4a5 5 0 0 1 0 7.2M18 5.8a8.5 8.5 0 0 1 0 12.4" />
        </>
      )}
      {name === 'mute' && (
        <>
          <path d="M4 9.5v5h3.6l4.4 3.8V5.7L7.6 9.5H4Z" />
          <path d="m16 9 5 6M21 9l-5 6" />
        </>
      )}
      {name === 'mic' && (
        <>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3M9 21h6" />
        </>
      )}
      {name === 'micOff' && (
        <>
          <path d="M9 5.5a3 3 0 0 1 6 0V11M9 9v2a3 3 0 0 0 4.6 2.5" />
          <path d="M5.5 11.5a6.5 6.5 0 0 0 9.5 5.7M18.5 11.5a6.4 6.4 0 0 1-.3 2" />
          <path d="M12 18v3M9 21h6M3 3l18 18" />
        </>
      )}
      {name === 'copy' && (
        <>
          <rect x="8" y="8" width="11" height="12" rx="2" />
          <path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h2" />
        </>
      )}
      {name === 'check' && <path d="m5 12.5 4.2 4.2L19 7" />}
      {name === 'close' && <path d="m6 6 12 12M18 6 6 18" />}
      {name === 'arrowLeft' && <path d="M20 12H4m6-6-6 6 6 6" />}
      {name === 'users' && (
        <>
          <circle cx="9" cy="8.5" r="3" />
          <path d="M3.5 20a5.5 5.5 0 0 1 11 0" />
          <path d="M16 5.7a3 3 0 0 1 0 5.6M17.5 14.4A5.5 5.5 0 0 1 21 20" />
        </>
      )}
      {name === 'crown' && (
        <path
          d="M3.4 7.5 7 10l2.4-5.2a2.8 2.8 0 0 1 5.2 0L17 10l3.6-2.5-1.2 9.8a1.5 1.5 0 0 1-1.5 1.3H6.1a1.5 1.5 0 0 1-1.5-1.3L3.4 7.5Z"
          fill="currentColor"
          stroke="none"
        />
      )}
      {name === 'wifiOff' && (
        <>
          <path d="M3 5.5A15 15 0 0 1 12 3a15 15 0 0 1 9 2.5M6.5 9a10.5 10.5 0 0 1 11 0M9.8 12.5a6 6 0 0 1 4.4 0M12 17h.01" />
          <path d="M3 3l18 18" />
        </>
      )}
      {name === 'sparkles' && (
        <>
          <path d="M12 3l1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5L12 3Z" />
          <path d="M19 15.5 20 18l2.5 1-2.5 1L19 22l-1-2-2.5-1 2.5-1 1-2.5Z" />
        </>
      )}
      {name === 'chevronRight' && <path d="m9 5 7 7-7 7" />}
      {name === 'play' && (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="m10 8.5 5 3.5-5 3.5v-7Z" fill="currentColor" stroke="none" />
        </>
      )}
      {name === 'cards' && (
        <>
          <rect x="7" y="3.5" width="11" height="15" rx="2" transform="rotate(8 12.5 11)" />
          <path d="M15.5 19.4 6.8 20.8a2 2 0 0 1-2.3-1.6L3 11.6" />
          <path d="M12.5 7.5v7M9 11h7" />
        </>
      )}
      {name === 'lock' && (
        <>
          <rect x="5" y="10" width="14" height="10" rx="2" />
          <path d="M8.5 10V7.5a3.5 3.5 0 0 1 7 0V10M12 14v2.5" />
        </>
      )}
      {name === 'timer' && (
        <>
          <circle cx="12" cy="13" r="8" />
          <path d="M12 9v4.5l2.5 1.5M9 2h6" />
        </>
      )}
      {name === 'star' && (
        <path d="M12 3.2 13.8 9l5.8 1.8-5.8 1.8L12 18.4l-1.8-5.8L4.4 10.8 10.2 9 12 3.2Z" />
      )}
      {name === 'eye' && (
        <>
          <path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
          <circle cx="12" cy="12" r="2.5" />
        </>
      )}
      {name === 'eyeOff' && (
        <>
          <path d="M4.2 7.3C2.9 8.7 2.5 12 2.5 12s3.5 6 9.5 6c1.6 0 3-.4 4.3-1M9.5 6.4A9.8 9.8 0 0 1 12 6c6 0 9.5 6 9.5 6a15 15 0 0 1-2.2 2.9" />
          <path d="M3 3l18 18M10.2 10.2a2.5 2.5 0 0 0 3.6 3.6" />
        </>
      )}
      {name === 'shuffle' && (
        <>
          <path d="M3 7h3.2c4.8 0 6.8 10 11.6 10H21M3 17h3.2c1.7 0 3.1-1.2 4.4-2.8M13.4 9.5C14.7 8 16 7 17.8 7H21" />
          <path d="m18 4 3 3-3 3M18 14l3 3-3 3" />
        </>
      )}
    </svg>
  );
}
