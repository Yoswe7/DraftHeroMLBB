import { useLiveQuery } from 'dexie-react-hooks';
import { RefreshCw, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import { SyncStatusPill } from './components/SyncStatusPill.jsx';
import { db } from './db/schema.js';
import { LiveDraftPage } from './features/draft/LiveDraftPage.jsx';
import { SettingsPage } from './features/settings/SettingsPage.jsx';
import { TeamPage } from './features/team/TeamPage.jsx';
import { TeamsPage } from './features/teams/TeamsPage.jsx';

function safeDecode(segment) {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

function parseHashRoute(hash) {
  const cleaned = (hash || '').replace(/^#/, '');
  const path = cleaned.startsWith('/') ? cleaned : `/${cleaned}`;
  if (path === '/' || path === '') {
    return { name: 'teams' };
  }
  if (path === '/settings') {
    return { name: 'settings' };
  }
  const draftMatch = path.match(/^\/teams\/([^/]+)\/draft\/?$/);
  if (draftMatch) {
    return { name: 'draft', teamId: safeDecode(draftMatch[1]) };
  }
  const teamMatch = path.match(/^\/teams\/([^/]+)\/?$/);
  if (teamMatch) {
    return { name: 'team', teamId: safeDecode(teamMatch[1]) };
  }
  return { name: 'teams' };
}

function AppShell({ updateAvailable = false, onApplyUpdate }) {
  const [route, setRoute] = useState(() => parseHashRoute(window.location.hash));
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );

  const outboxCount = useLiveQuery(() => db.sync_outbox.count(), [], 0);

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute(window.location.hash));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  function navigate(targetHash) {
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    } else {
      setRoute(parseHashRoute(targetHash));
    }
  }

  const showHeader = route.name !== 'draft';

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-slate-100">
      {showHeader ? (
        <header className="sticky top-0 z-30 border-b border-border-subtle bg-canvas/95 backdrop-blur pt-safe">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
            <a
              href="#/"
              className="inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-lg pr-2 text-sm font-bold tracking-tight text-slate-50 transition-colors hover:text-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="h-6 w-6 shrink-0"
                fill="none"
              >
                <path
                  d="M12 2.5L20 7.2V12.8C20 17.1 16.6 20.6 12 22C7.4 20.6 4 17.1 4 12.8V7.2L12 2.5Z"
                  className="fill-accent/15 stroke-accent"
                  strokeWidth="1.75"
                />
                <path
                  d="M12 7.5L15.5 12L12 16.5L8.5 12L12 7.5Z"
                  className="fill-accent"
                />
              </svg>
              <span>MLBB Scout</span>
            </a>

            <div className="flex items-center gap-2">
              {updateAvailable && onApplyUpdate ? (
                <button
                  type="button"
                  onClick={onApplyUpdate}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-accent/40 bg-accent/15 px-2.5 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                >
                  <RefreshCw aria-hidden="true" className="h-3 w-3" />
                  <span>Update</span>
                </button>
              ) : null}

              <SyncStatusPill isOnline={isOnline} outboxCount={outboxCount} mode="local" />

              <button
                type="button"
                onClick={() => navigate('#/settings')}
                aria-label="Settings"
                aria-current={route.name === 'settings' ? 'page' : undefined}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-lg border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                  route.name === 'settings'
                    ? 'border-accent/50 bg-accent/15 text-accent'
                    : 'border-border-subtle bg-surface text-slate-300 hover:bg-surface-raised hover:text-slate-50'
                }`}
              >
                <Settings aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>
      ) : null}

      {route.name === 'teams' ? (
        <TeamsPage
          onOpenTeam={(id) => navigate(`#/teams/${encodeURIComponent(id)}`)}
          onOpenDraft={(id) => navigate(`#/teams/${encodeURIComponent(id)}/draft`)}
          onOpenSettings={() => navigate('#/settings')}
          updateAvailable={updateAvailable}
          onApplyUpdate={onApplyUpdate}
        />
      ) : route.name === 'team' ? (
        <TeamPage
          teamId={route.teamId}
          onBack={() => navigate('#/')}
          onOpenDraft={(id) => navigate(`#/teams/${encodeURIComponent(id)}/draft`)}
        />
      ) : route.name === 'draft' ? (
        <LiveDraftPage
          teamId={route.teamId}
          onBack={() => navigate(`#/teams/${encodeURIComponent(route.teamId)}`)}
        />
      ) : (
        <SettingsPage
          onBack={() => navigate('#/')}
          updateAvailable={updateAvailable}
          onApplyUpdate={onApplyUpdate}
        />
      )}
    </div>
  );
}

export function App({ updateAvailable = false, onApplyUpdate }) {
  return (
    <ErrorBoundary>
      <AppShell updateAvailable={updateAvailable} onApplyUpdate={onApplyUpdate} />
    </ErrorBoundary>
  );
}

export default App;
