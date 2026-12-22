export function SyncStatusPill({
  isOnline = true,
  outboxCount = 0,
  mode = 'local',
  syncState = 'idle',
  className = '',
}) {
  const safeOutbox = Number.isFinite(outboxCount) && outboxCount > 0 ? Math.floor(outboxCount) : 0;

  let dotClass = 'bg-win';
  let label = 'Synced';

  if (syncState === 'revoked') {
    dotClass = 'bg-loss';
    label = 'Disconnected';
  } else if (syncState === 'syncing') {
    dotClass = 'bg-accent animate-pulse motion-reduce:animate-none';
    label = 'Syncing…';
  } else if (!isOnline) {
    dotClass = 'bg-pick';
    label = safeOutbox > 0 ? `Offline · ${safeOutbox} queued` : 'Offline';
  } else if (mode === 'local' && safeOutbox === 0) {
    dotClass = 'bg-accent/80';
    label = 'Local only';
  } else if (safeOutbox > 0) {
    dotClass = 'bg-accent';
    label = `${safeOutbox} queued`;
  } else if (syncState === 'error') {
    dotClass = 'bg-pick';
    label = 'Sync retry';
  }

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border-subtle bg-surface px-2.5 py-1 text-xs font-medium text-slate-200 tabular-nums ${className}`.trim()}
    >
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dotClass}`} />
      <span>{label}</span>
    </span>
  );
}

export default SyncStatusPill;
