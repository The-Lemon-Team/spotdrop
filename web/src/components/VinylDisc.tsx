import React, { memo, useEffect, useState } from 'react';
import { Disc3 } from 'lucide-react';
import { getTrackInitials, getVinylPalette } from '../utils/coverArt';

interface VinylDiscProps {
  artworkUrl?: string | null;
  title?: string;
  artist?: string;
  isPlaying?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showTonearm?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { outer: 'w-10 h-10 sm:w-11 sm:h-11', label: 'w-4 h-4 sm:w-5 sm:h-5', spindle: 'w-1.5 h-1.5', text: 'text-[7px] sm:text-[8px]' },
  md: { outer: 'w-20 h-20', label: 'w-8 h-8', spindle: 'w-2 h-2', text: 'text-[10px]' },
  lg: { outer: 'w-32 h-32 sm:w-40 sm:h-40', label: 'w-14 h-14 sm:w-16 sm:h-16', spindle: 'w-3 h-3', text: 'text-xs' },
  xl: { outer: 'w-40 h-40 sm:w-52 sm:h-52', label: 'w-18 h-18 sm:w-24 sm:h-24', spindle: 'w-3.5 h-3.5', text: 'text-sm' },
};

export const VinylDisc: React.FC<VinylDiscProps> = memo(function VinylDisc({
  artworkUrl,
  title,
  artist,
  isPlaying = false,
  size = 'lg',
  showTonearm = false,
  className = '',
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [artworkUrl]);

  const dims = SIZE_MAP[size];
  const palette = getVinylPalette(`${artist || ''}|${title || ''}`);
  const initials = getTrackInitials(title, artist);
  const showImage = Boolean(artworkUrl) && !imgFailed;

  return (
    <div className={`relative inline-flex items-center justify-center select-none ${className}`}>
      {/* Ambient glow behind record */}
      <div
        className="absolute inset-1 rounded-full blur-2xl transition-all duration-700 pointer-events-none"
        style={{
          background: palette.glow,
          opacity: isPlaying ? 0.95 : 0.45,
          transform: isPlaying ? 'scale(1.06)' : 'scale(0.95)',
        }}
      />

      {/* Vinyl Record */}
      <div
        className={`relative ${dims.outer} rounded-full vinyl-disc flex items-center justify-center animate-vinyl-spin ${
          isPlaying ? '' : 'vinyl-paused'
        }`}
      >
        {/* Subtle inner groove highlight ring */}
        <div className="absolute inset-2.5 rounded-full border border-white/[0.06] pointer-events-none" />
        <div className="absolute inset-5 rounded-full border border-white/[0.04] pointer-events-none" />

        {/* Center Label */}
        <div
          className={`relative ${dims.label} rounded-full overflow-hidden border-2 border-[#09090B] shadow-inner flex items-center justify-center bg-gradient-to-br ${palette.gradient}`}
        >
          {showImage ? (
            <img
              src={artworkUrl!}
              alt={title || 'Vinyl cover'}
              className="w-full h-full object-cover"
              loading="lazy"
              onError={() => setImgFailed(true)}
            />
          ) : (
            <span className={`font-display font-extrabold tracking-tight text-white/95 ${dims.text}`}>
              {initials}
            </span>
          )}
          {/* Center Spindle Hole */}
          <div
            className={`absolute ${dims.spindle} rounded-full bg-[#09090B] border border-white/25 shadow-sm`}
          />
        </div>
      </div>

      {/* Decorative Tonearm */}
      {showTonearm && (
        <div
          className="hidden sm:block absolute -top-2 -right-3 pointer-events-none transition-transform duration-700 origin-[85%_15%]"
          style={{ transform: isPlaying ? 'rotate(16deg)' : 'rotate(0deg)' }}
        >
          <div className="w-6 h-6 rounded-full bg-[#24242E] border border-white/15 shadow-lg flex items-center justify-center">
            <div className="w-2.5 h-2.5 rounded-full bg-[#E8FF47]/80" />
          </div>
          <div className="w-1 h-20 bg-gradient-to-b from-zinc-300 via-zinc-500 to-zinc-700 mx-auto -mt-1 rounded-full origin-top rotate-[22deg] shadow-md" />
        </div>
      )}
    </div>
  );
});

interface TrackCoverArtProps {
  artworkUrl?: string | null;
  title: string;
  artist: string;
  sizeClass?: string;
  roundedClass?: string;
  isPlaying?: boolean;
  showPeekingVinyl?: boolean;
}

export const TrackCoverArt: React.FC<TrackCoverArtProps> = memo(function TrackCoverArt({
  artworkUrl,
  title,
  artist,
  sizeClass = 'w-12 h-12',
  roundedClass = 'rounded-xl',
  isPlaying = false,
  showPeekingVinyl = false,
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [artworkUrl]);

  const palette = getVinylPalette(`${artist}|${title}`);
  const initials = getTrackInitials(title, artist);
  const showImage = Boolean(artworkUrl) && !imgFailed;

  return (
    <div className={`relative shrink-0 ${sizeClass}`}>
      {/* Separate positioning wrapper from spinning disc to avoid CSS transform conflicts on mobile WebViews */}
      {showPeekingVinyl && (
        <div
          className={`absolute top-1/2 -translate-y-1/2 right-0 w-[82%] h-[82%] transition-transform duration-500 ease-out pointer-events-none ${
            isPlaying
              ? 'translate-x-[22%] sm:translate-x-[28%]'
              : 'translate-x-[10%] group-hover:translate-x-[24%]'
          }`}
        >
          <div
            className={`w-full h-full rounded-full vinyl-disc animate-vinyl-spin ${
              isPlaying ? '' : 'vinyl-paused'
            }`}
          >
            <div
              className="w-[36%] h-[36%] rounded-full absolute inset-0 m-auto border border-black/80"
              style={{ backgroundColor: palette.primary }}
            />
          </div>
        </div>
      )}

      <div
        className={`relative z-10 w-full h-full ${roundedClass} overflow-hidden border border-white/10 bg-[#14141B] flex items-center justify-center shadow-lg`}
      >
        {showImage ? (
          <img
            src={artworkUrl!}
            alt={title}
            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            loading="lazy"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <div
            className={`w-full h-full bg-gradient-to-br ${palette.gradient} flex flex-col items-center justify-center text-center p-1.5`}
          >
            <Disc3
              className="w-4 h-4 sm:w-5 sm:h-5 opacity-80 mb-0.5 shrink-0"
              style={{ color: palette.primary }}
            />
            <span className="font-display font-bold text-[10px] sm:text-xs tracking-wider text-white/90 leading-none">
              {initials}
            </span>
          </div>
        )}
      </div>
    </div>
  );
});

interface PlaylistCoverCollageProps {
  covers: string[];
  name: string;
  sizeClass?: string;
  roundedClass?: string;
  subtitle?: string;
}

export const PlaylistCoverCollage: React.FC<PlaylistCoverCollageProps> = memo(function PlaylistCoverCollage({
  covers,
  name,
  sizeClass = 'w-full aspect-square',
  roundedClass = 'rounded-xl',
  subtitle = 'Playlist',
}) {
  const [failedUrls, setFailedUrls] = useState<Set<string>>(() => new Set());

  const coversKey = covers.join('|');
  useEffect(() => {
    setFailedUrls(new Set());
  }, [coversKey]);

  const validCovers = covers.filter((src) => src && !failedUrls.has(src));
  const palette = getVinylPalette(name);

  const handleError = (src: string) => {
    setFailedUrls((prev) => {
      if (prev.has(src)) return prev;
      const next = new Set(prev);
      next.add(src);
      return next;
    });
  };

  return (
    <div
      className={`relative ${sizeClass} ${roundedClass} overflow-hidden border border-white/10 bg-[#18181F] shadow-xl`}
    >
      {validCovers.length >= 4 ? (
        <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
          {validCovers.slice(0, 4).map((src, i) => (
            <img
              key={`${src}-${i}`}
              src={src}
              alt=""
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              loading="lazy"
              onError={() => handleError(src)}
            />
          ))}
        </div>
      ) : validCovers.length > 0 ? (
        <img
          src={validCovers[0]}
          alt={name}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
          loading="lazy"
          onError={() => handleError(validCovers[0])}
        />
      ) : (
        <div
          className={`w-full h-full bg-gradient-to-br ${palette.gradient} flex flex-col items-center justify-center p-3 text-center`}
        >
          <Disc3
            className="w-9 h-9 sm:w-11 sm:h-11 opacity-80 mb-1"
            style={{ color: palette.primary }}
          />
          <span className="font-display text-[10px] uppercase tracking-widest text-white/75">
            {subtitle}
          </span>
        </div>
      )}
    </div>
  );
});
