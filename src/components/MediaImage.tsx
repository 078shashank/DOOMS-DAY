import { useEffect, useState } from 'react';
import {
  Atom,
  Compass,
  Film,
  Flame,
  Shield,
  Sparkles,
  Zap,
} from 'lucide-react';
import {
  buildMediaSrcSet,
  resolveMediaUrl,
  type TitleTheme,
  type TmdbImageSize,
} from '../../shared/types';

interface MediaImageProps {
  pathOrUrl?: string | null;
  size?: TmdbImageSize;
  alt: string;
  theme?: TitleTheme;
  className?: string;
  objectFit?: 'cover' | 'contain';
}

function EmblemIcon({ emblem, className }: { emblem?: string; className?: string }) {
  switch ((emblem || '').toLowerCase()) {
    case 'shield':
      return <Shield className={className} />;
    case 'lightning':
    case 'mjolnir':
      return <Zap className={className} />;
    case 'atom':
    case 'quantum':
      return <Atom className={className} />;
    case 'galaxy':
    case 'stardust':
      return <Sparkles className={className} />;
    case 'tva':
    case 'sanctum':
      return <Compass className={className} />;
    case 'reactor':
      return <Flame className={className} />;
    default:
      return <Film className={className} />;
  }
}

/**
 * Reusable media image renderer with strict origin allowlist, responsive TMDB srcSet,
 * and automatic DB-themed gradient + emblem fallback (never displays broken-image alt text).
 */
export function MediaImage({
  pathOrUrl,
  size = 'w342',
  alt,
  theme,
  className = '',
  objectFit = 'cover',
}: MediaImageProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [pathOrUrl]);

  const resolved = resolveMediaUrl(pathOrUrl, size);
  const srcSet = buildMediaSrcSet(pathOrUrl);

  const primary = theme?.primaryAccent || '#1e293b';
  const secondary = theme?.secondaryAccent || '#475569';

  if (!resolved || failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`relative overflow-hidden flex flex-col items-center justify-center text-white/90 select-none ${className}`}
        style={{
          background: `linear-gradient(135deg, ${primary} 0%, #0f172a 55%, ${secondary} 100%)`,
        }}
      >
        <EmblemIcon emblem={theme?.emblem} className="w-6 h-6 opacity-85" />
      </div>
    );
  }

  return (
    <img
      src={resolved}
      srcSet={srcSet}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${objectFit === 'contain' ? 'object-contain' : 'object-cover'} ${className}`}
    />
  );
}
