import { useState } from 'react';
import { getHeroDisplay } from '../data/heroes.js';

const SIZE_CLASSES = {
  sm: 'h-7 w-7 text-[10px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
  xl: 'h-12 w-12 text-sm',
};

const SHAPE_CLASSES = {
  square: {
    sm: 'rounded-md',
    md: 'rounded-lg',
    lg: 'rounded-lg',
    xl: 'rounded-xl',
  },
  circle: {
    sm: 'rounded-full',
    md: 'rounded-full',
    lg: 'rounded-full',
    xl: 'rounded-full',
  },
};

const ROLE_CLASSES = {
  Tank: 'bg-sky-500/15 border-sky-400/50 text-sky-200',
  Fighter: 'bg-orange-500/15 border-orange-400/50 text-orange-200',
  Assassin: 'bg-violet-500/15 border-violet-400/50 text-violet-200',
  Mage: 'bg-indigo-500/15 border-indigo-400/50 text-indigo-200',
  Marksman: 'bg-amber-500/15 border-amber-400/50 text-amber-200',
  Support: 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200',
  Unknown: 'bg-slate-500/15 border-slate-500/40 text-slate-300',
};

export function HeroBadge({
  heroId,
  size = 'md',
  shape = 'square',
  dimmed = false,
  showTitle = false,
  className = '',
}) {
  const hero = getHeroDisplay(heroId);
  const [failedHeroId, setFailedHeroId] = useState(null);
  const primaryRole = hero.roles?.[0] ?? 'Unknown';
  const roleClass = ROLE_CLASSES[primaryRole] ?? ROLE_CLASSES.Unknown;
  const sizeClass = SIZE_CLASSES[size] ?? SIZE_CLASSES.md;
  const radiusClass = SHAPE_CLASSES[shape]?.[size] ?? SHAPE_CLASSES.square.md;
  const dimClass = dimmed ? 'opacity-40 grayscale' : '';
  const showImage = !hero.isUnknown && failedHeroId !== hero.id;

  return (
    <span
      title={hero.name}
      role={showTitle ? 'img' : undefined}
      aria-label={showTitle ? hero.name : undefined}
      aria-hidden={showTitle ? undefined : true}
      className={`inline-flex shrink-0 select-none items-center justify-center overflow-hidden border font-bold tracking-tight ${sizeClass} ${radiusClass} ${roleClass} ${dimClass} ${className}`.trim()}
    >
      {showImage ? (
        <img
          src={`/heroes/${hero.id}.png`}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setFailedHeroId(hero.id)}
          className="h-full w-full object-cover"
        />
      ) : (
        hero.short
      )}
    </span>
  );
}

export default HeroBadge;
