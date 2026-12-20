export interface FortTranLogoProps {
  size?: 'sm' | 'md' | 'lg' | number;
  showWordmark?: boolean;
  className?: string;
  variant?: 'default' | 'ai';
}

export function FortTranLogo({
  size = 'md',
  showWordmark = false,
  className = '',
  variant = 'default',
}: FortTranLogoProps) {
  const dimension =
    size === 'sm' ? 24 : size === 'lg' ? 48 : size === 'md' ? 32 : typeof size === 'number' ? size : 32;

  const isAi = variant === 'ai';

  return (
    <div className={`inline-flex items-center gap-2.5 shrink-0 ${className}`}>
      <svg
        width={dimension}
        height={dimension}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 transition-transform"
        aria-label="FortTran logo"
      >
        {/* Rounded Squircle App Container matching official FortTran brand icon */}
        <rect width="64" height="64" rx="16" fill="#1C1B19" />

        {/* Castellated Fortress Shield & Chat Tail */}
        <path
          d="M16 16H22V20H27.5V15H36.5V20H42V16H48V34.5C48 43 39 48.8 32 51.5C27.5 49.8 23.2 47.4 20.3 44.3L15.8 49.2L17.6 40.8C16.5 38.8 16 36.7 16 34.5V16Z"
          fill="#FAF9F5"
          fillOpacity="0.03"
          stroke="#D97757"
          strokeWidth="3.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Bold Geometric 'F' Lettermark */}
        <path
          d="M26 23.5H39V28H31V32H37V36.5H31V42.5H26V23.5Z"
          fill="#FAF9F5"
        />

        {/* Four-Point Sparkle */}
        <path
          d="M41.5 16.5L42.7 20L46 21L42.7 22L41.5 25.5L40.3 22L37 21L40.3 20L41.5 16.5Z"
          fill={isAi ? '#F59E0B' : '#D97757'}
        />
      </svg>

      {showWordmark && (
        <span
          className="font-display font-bold tracking-tight text-[var(--text-primary)]"
          style={{
            fontSize: dimension <= 26 ? '14px' : dimension >= 42 ? '22px' : '17px',
          }}
        >
          FortTran
        </span>
      )}
    </div>
  );
}
