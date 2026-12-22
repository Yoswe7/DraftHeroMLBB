import { useId, useMemo, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { searchHeroes } from '../data/heroes.js';
import { HeroBadge } from './HeroBadge.jsx';

const EMPTY_IDS = [];

export function HeroAutocomplete({
  value,
  onSelect,
  placeholder = 'Search hero (e.g. yz, haya)...',
  autoFocus = false,
  excludedIds = EMPTY_IDS,
  disabled = false,
  id,
  className = '',
  clearOnSelect = true,
  'aria-label': ariaLabel,
}) {
  const reactId = useId();
  const inputId = id || `hero-autocomplete-${reactId}`;
  const listboxId = `${inputId}-listbox`;

  const [query, setQuery] = useState(value ?? '');
  const [prevValue, setPrevValue] = useState(value);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const inputRef = useRef(null);
  const optionRefs = useRef([]);

  // Keep input synced when a controlled value prop changes without an effect cascade.
  if (value !== prevValue) {
    setPrevValue(value);
    setQuery(value ?? '');
  }

  const results = useMemo(() => searchHeroes(query, 10), [query]);
  const excludedSet = useMemo(
    () => new Set(excludedIds.map((item) => String(item).toLowerCase())),
    [excludedIds],
  );

  const safeActiveIndex = results.length === 0 ? -1 : Math.min(activeIndex, results.length - 1);
  const activeHero = safeActiveIndex >= 0 ? results[safeActiveIndex] : null;
  const showDropdown = isOpen && !disabled;

  function scrollOptionIntoView(index) {
    const el = optionRefs.current[index];
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }

  function selectHero(hero) {
    if (!hero || disabled) return;
    onSelect?.(hero);
    setQuery(clearOnSelect ? '' : hero.name);
    setActiveIndex(0);
    setIsOpen(false);
  }

  function handleKeyDown(event) {
    if (disabled) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(0);
        return;
      }
      if (results.length === 0) return;
      const next = (safeActiveIndex + 1) % results.length;
      setActiveIndex(next);
      scrollOptionIntoView(next);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setActiveIndex(Math.max(results.length - 1, 0));
        return;
      }
      if (results.length === 0) return;
      const next = (safeActiveIndex - 1 + results.length) % results.length;
      setActiveIndex(next);
      scrollOptionIntoView(next);
      return;
    }

    if (event.key === 'Enter' && showDropdown && activeHero) {
      event.preventDefault();
      selectHero(activeHero);
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
    }
  }

  function handleClear() {
    setQuery('');
    setActiveIndex(0);
    setIsOpen(true);
    inputRef.current?.focus();
  }

  return (
    <div className={`relative w-full ${className}`.trim()}>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
        />
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          autoFocus={autoFocus}
          disabled={disabled}
          value={query}
          placeholder={placeholder}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? listboxId : undefined}
          aria-activedescendant={
            showDropdown && activeHero ? `${listboxId}-opt-${activeHero.id}` : undefined
          }
          onFocus={() => {
            if (!disabled) setIsOpen(true);
          }}
          onBlur={() => {
            setIsOpen(false);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
            if (!isOpen) setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="min-h-[42px] w-full rounded-lg border border-border-subtle bg-surface pl-9 pr-10 text-sm text-slate-100 placeholder:text-muted/80 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:cursor-not-allowed disabled:opacity-50"
        />
        {query && !disabled ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Clear hero search"
            onMouseDown={(event) => {
              event.preventDefault();
              handleClear();
            }}
            className="absolute right-0.5 top-1/2 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-md text-muted hover:text-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
          >
            <X aria-hidden="true" className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      {showDropdown ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Matching heroes"
          className="absolute left-0 right-0 z-40 mt-1 max-h-72 overflow-y-auto rounded-lg border border-border-subtle bg-surface-raised py-1 shadow-lg shadow-black/45"
        >
          {results.length === 0 ? (
            <li
              role="status"
              className="flex min-h-[44px] items-center px-3 py-2 text-sm text-muted"
            >
              No heroes match &ldquo;{query.trim()}&rdquo;
            </li>
          ) : (
            results.map((hero, index) => {
              const isActive = index === safeActiveIndex;
              const isExcluded = excludedSet.has(hero.id.toLowerCase());
              const subtitle = [hero.roles?.join(' / '), hero.lanes?.join(', ')]
                .filter(Boolean)
                .join(' · ');

              return (
                <li
                  key={hero.id}
                  ref={(node) => {
                    optionRefs.current[index] = node;
                  }}
                  id={`${listboxId}-opt-${hero.id}`}
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(index)}
                  onMouseDown={(event) => {
                    // Prevent input blur before selection runs.
                    event.preventDefault();
                    selectHero(hero);
                  }}
                  className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 px-3 py-2 text-left transition-colors ${
                    isActive ? 'bg-accent/15 text-slate-50' : 'text-slate-200 hover:bg-white/5'
                  } ${isExcluded ? 'opacity-65' : ''}`.trim()}
                >
                  <HeroBadge heroId={hero.id} size="sm" dimmed={isExcluded} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium leading-tight">{hero.name}</div>
                    {subtitle ? (
                      <div className="truncate text-xs text-muted leading-tight">{subtitle}</div>
                    ) : null}
                  </div>
                  {isExcluded ? (
                    <span className="shrink-0 rounded border border-border-subtle bg-surface px-1.5 py-0.5 text-[11px] font-medium text-muted">
                      In pool
                    </span>
                  ) : null}
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}

export default HeroAutocomplete;
