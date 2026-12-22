import { getHeroDisplay } from '../data/heroes.js';

const SIZE_CLASSES = {
  sm: 'h-7 w-7 text-[10px] rounded-md',
  md: 'h-9 w-9 text-xs rounded-lg',
  lg: 'h-11 w-11 text-sm rounded-lg',
};

const ROLE_CLASSES = {
  Tank: 'bg-sky-500/15 border-sky-400/40 text-sky-200',
  Fighter: 'bg-orange-500/15 border-orange-400/40 text-orange-200',
  Assassin: 'bg-violet-500/15 border-violet-400/40 text-violet-200',
  Mage: 'bg-indigo-500/15 border-indigo-400/40 text-indigo-200',
  Marksman: 'bg-amber-500/15 border-amber-400/40 text-amber-200',
  Support: 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200',
  Unknown: 'bg-slate-500/15 border-slate-500/40 text-slate-300',
};

export function HeroBadge({ heroId, size = 'md', dimmed = false, showTitle = false, className = '' }) {
  const hero = getHeroDisplay(heroId);
  const primaryRole = hero.roles?.[0] ?? 'Unknown';
  const roleClass = ROLE_CLASSES[primaryRole] ?? ROLE_CLASSES.Unknown;
  const sizeClass = SIZE_CLASSES[size] ?? SIZE_CLASSES.md;
  const dimClass = dimmed ? 'opacity-40 grayscale' : '';

  return (
    <span
      title={hero.name}
      role={showTitle ? 'img' : undefined}
      aria-label={showTitle ? hero.name : undefined}
      aria-hidden={showTitle ? undefined : true}
      className={`inline-flex shrink-0 select-none items-center justify-center border font-bold tracking-tight ${sizeClass} ${roleClass} ${dimClass} ${className}`.trim()}
    >
      {hero.short}
    </span>
  );
}

export default HeroBadge;
