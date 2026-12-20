import { useState } from 'react';
import { Bookmark, Users } from 'lucide-react';
import type { ChatType } from '../types/chat';

interface AvatarProps {
  name: string;
  photoURL?: string;
  type?: ChatType;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-9 h-9 text-xs',
  md: 'w-11 h-11 text-sm',
  lg: 'w-12 h-12 text-base',
  xl: 'w-20 h-20 text-2xl',
};

const PALETTES = [
  'bg-[#3B5BDB] text-white',
  'bg-[#1D4ED8] text-white',
  'bg-[#0284C7] text-white',
  'bg-[#4338CA] text-white',
  'bg-[#334155] text-white',
  'bg-[#1E40AF] text-white',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getPaletteIndex(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % PALETTES.length;
}

export function Avatar({
  name,
  photoURL,
  type = 'direct',
  size = 'md',
  online = false,
}: AvatarProps) {
  const [imgError, setImgError] = useState(false);
  const sizeClass = SIZE_CLASSES[size];

  const renderCore = () => {
    if (type === 'self') {
      return (
        <div
          className={`${sizeClass} rounded-full shrink-0 flex items-center justify-center bg-[var(--accent)] text-white font-display font-semibold select-none`}
          aria-hidden="true"
        >
          <Bookmark className={size === 'xl' ? 'w-8 h-8' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
        </div>
      );
    }

    if (photoURL && !imgError) {
      return (
        <img
          src={photoURL}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${sizeClass} rounded-full shrink-0 object-cover bg-slate-200 dark:bg-slate-800 select-none`}
        />
      );
    }

    if (type === 'group') {
      return (
        <div
          className={`${sizeClass} rounded-full shrink-0 flex items-center justify-center bg-[#334155] dark:bg-[#1E293B] text-white font-display font-semibold select-none`}
          aria-hidden="true"
        >
          <Users className={size === 'xl' ? 'w-8 h-8' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
        </div>
      );
    }

    const palette = PALETTES[getPaletteIndex(name)];
    return (
      <div
        className={`${sizeClass} rounded-full shrink-0 flex items-center justify-center ${palette} font-display font-semibold select-none`}
        aria-hidden="true"
      >
        {getInitials(name)}
      </div>
    );
  };

  if (!online) return renderCore();

  return (
    <div className="relative shrink-0">
      {renderCore()}
      <span
        aria-label="Online"
        className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-sky-500 ring-2 ring-white dark:ring-[#111622]"
      />
    </div>
  );
}
