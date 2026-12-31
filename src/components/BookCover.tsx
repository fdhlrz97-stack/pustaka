import { useState } from 'react';

interface BookCoverProps {
  title: string;
  author: string;
  coverUrl?: string;
  coverAccent?: string;
  className?: string;
  compact?: boolean;
}

const PALETTES = [
  { bg: '#22303F', ink: '#F1F3F5', rule: 'rgba(241,243,245,0.22)' },
  { bg: '#2F3E34', ink: '#F0F3F0', rule: 'rgba(240,243,240,0.22)' },
  { bg: '#45352B', ink: '#F5EFE8', rule: 'rgba(245,239,232,0.22)' },
  { bg: '#313440', ink: '#F0F1F4', rule: 'rgba(240,241,244,0.22)' },
  { bg: '#483037', ink: '#F5ECEF', rule: 'rgba(245,236,239,0.22)' },
];

function hashString(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export function BookCover({
  title,
  author,
  coverUrl,
  coverAccent,
  className = '',
  compact = false,
}: BookCoverProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const palette = PALETTES[hashString(title) % PALETTES.length];
  const bg = coverAccent || palette.bg;

  if (coverUrl && !imgFailed) {
    return (
      <div
        className={`book-cover-frame relative aspect-[2/3] overflow-hidden rounded-[6px] bg-[var(--bg-subtle)] ${className}`}
      >
        <img
          src={coverUrl}
          alt={`Sampul ${title}`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
        {/* Subtle physical book spine crease & light edge */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-3.5"
          style={{
            background:
              'linear-gradient(90deg, rgba(0,0,0,0.22) 0%, rgba(255,255,255,0.14) 38%, rgba(0,0,0,0.08) 72%, transparent 100%)',
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 rounded-[6px]"
          style={{ boxShadow: 'inset 0 0 0 0.5px rgba(255,255,255,0.16)' }}
        />
      </div>
    );
  }

  return (
    <div
      className={`book-cover-frame relative flex aspect-[2/3] flex-col justify-between overflow-hidden rounded-[6px] p-5 select-none ${className}`}
      style={{
        backgroundColor: bg,
        color: palette.ink,
      }}
    >
      {/* Subtle spine crease */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-4"
        style={{
          background:
            'linear-gradient(90deg, rgba(0,0,0,0.28) 0%, rgba(255,255,255,0.1) 40%, rgba(0,0,0,0.08) 76%, transparent 100%)',
        }}
      />
      <div
        className="pointer-events-none absolute inset-3.5 rounded-[2px]"
        style={{ border: `1px solid ${palette.rule}` }}
      />

      <div className="relative z-10 text-center">
        {!compact && (
          <div className="mx-auto mt-1 h-px w-6 opacity-35" style={{ backgroundColor: palette.ink }} />
        )}
      </div>

      <div className="relative z-10 my-auto px-1 text-center">
        <p
          className={`font-serif-editorial font-medium leading-snug tracking-tight ${
            compact ? 'text-xs line-clamp-3' : 'text-lg line-clamp-4 sm:text-[19px]'
          }`}
          style={{ textWrap: 'balance' }}
        >
          {title}
        </p>
      </div>

      {!compact && (
        <div className="relative z-10 px-1 text-center">
          <div className="mx-auto mb-2 h-px w-7 opacity-35" style={{ backgroundColor: palette.ink }} />
          <p className="truncate text-[11px] tracking-wide opacity-75">{author}</p>
        </div>
      )}
    </div>
  );
}
