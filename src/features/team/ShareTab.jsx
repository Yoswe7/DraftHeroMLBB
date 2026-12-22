import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  Copy,
  Download,
  Eye,
  Link2,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import { repo } from '../../db/repository.js';
import { useAuth } from '../../sync/AuthContext.jsx';
import { syncEngine } from '../../sync/syncEngine.js';
import { InlineSignInForm } from '../auth/JoinSharePage.jsx';

const ACCESS_MODES = [
  { value: 'cloud_private', label: 'Cloud private (only me)' },
  { value: 'link_viewer', label: 'Anyone with link: Viewer (no sign-in)' },
  { value: 'link_editor', label: 'Anyone with link: Editor (sign-in required)' },
];

const ROLE_LABELS = {
  owner: 'Owner',
  editor: 'Editor',
  viewer: 'Viewer',
  revoked: 'Disconnected',
  local: 'Local owner',
};

function slugify(name) {
  return (
    String(name ?? 'team')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'team'
  );
}

function buildShareUrl(token) {
  if (!token || typeof window === 'undefined') return '';
  return `${window.location.origin}${window.location.pathname}#/join/${token}`;
}

export function ShareTab({ team, role = 'local', readOnly = false }) {
  const { configured, user, isAnonymous } = useAuth();
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState(false);
  const [exportError, setExportError] = useState('');

  const [cloudBusy, setCloudBusy] = useState(false);
  const [cloudError, setCloudError] = useState('');
  const [cloudNotice, setCloudNotice] = useState('');
  const [showSignIn, setShowSignIn] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);

  const [accessLoading, setAccessLoading] = useState(false);
  const [members, setMembers] = useState([]);
  const [invites, setInvites] = useState([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('viewer');
  const [inviteBusy, setInviteBusy] = useState(false);

  const isRealUser = Boolean(user && !isAnonymous);
  const isPrivateLocal = !team.shareMode || team.shareMode === 'private';
  const isOwner =
    !isPrivateLocal &&
    (role === 'owner' || (isRealUser && Boolean(team.ownerId) && team.ownerId === user.id));
  const isRevoked = role === 'revoked' || team.syncState === 'revoked';
  const shareUrl = buildShareUrl(team.shareToken);

  const loadAccess = useCallback(async () => {
    if (!configured || !isOwner || !isRealUser) return;
    setAccessLoading(true);
    try {
      const data = await syncEngine.listTeamAccess(team.id);
      setMembers(data.members ?? []);
      setInvites((data.invites ?? []).filter((inv) => !inv.acceptedAt));
    } catch (err) {
      setCloudError(err?.message || 'Could not load members and invites.');
    } finally {
      setAccessLoading(false);
    }
  }, [configured, isOwner, isRealUser, team.id]);

  useEffect(() => {
    if (!configured || !isOwner || !isRealUser) return undefined;
    let cancelled = false;
    syncEngine
      .listTeamAccess(team.id)
      .then((data) => {
        if (cancelled) return;
        setMembers(data.members ?? []);
        setInvites((data.invites ?? []).filter((inv) => !inv.acceptedAt));
      })
      .catch((err) => {
        if (cancelled) return;
        setCloudError(err?.message || 'Could not load members and invites.');
      });
    return () => {
      cancelled = true;
    };
  }, [configured, isOwner, isRealUser, team.id]);

  async function handleExportJson() {
    setExporting(true);
    setExportError('');
    setExported(false);
    try {
      const payload = await repo.exportBackupData(team.id);
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const dateStamp = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `mlbb-scout-${slugify(team.name)}-${dateStamp}.json`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Delay revoke so mobile WebViews finish reading the blob URL before release.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExported(true);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export team JSON.');
    } finally {
      setExporting(false);
    }
  }

  async function handleEnableCloudSync() {
    setCloudError('');
    setCloudNotice('');
    if (!isRealUser) {
      setShowSignIn(true);
      return;
    }
    setCloudBusy(true);
    try {
      await syncEngine.promoteTeamToCloud(team.id, user.id, 'cloud_private');
      const result = await syncEngine.flushOutbox();
      if (result.failed > 0) {
        setCloudNotice('Enabled cloud sync. Changes are queued locally and will retry online.');
      } else {
        setCloudNotice('Cloud sync enabled. Your team is private to your account.');
      }
    } catch (err) {
      setCloudError(err?.message || 'Could not enable cloud sync.');
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleAccessModeChange(nextMode) {
    if (nextMode === team.shareMode) return;
    setCloudBusy(true);
    setCloudError('');
    setCloudNotice('');
    setConfirmRegenerate(false);
    try {
      await syncEngine.rotateTeamShareToken(team.id, nextMode, false);
      setCloudNotice(
        nextMode === 'cloud_private'
          ? 'Share links disabled. Only invited members and you have access.'
          : 'Access updated.',
      );
    } catch (err) {
      setCloudError(err?.message || 'Could not update share settings.');
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleRegenerateLink() {
    setCloudBusy(true);
    setCloudError('');
    setCloudNotice('');
    try {
      await syncEngine.rotateTeamShareToken(team.id, team.shareMode, true);
      setConfirmRegenerate(false);
      setCopied(false);
      setCloudNotice('New link generated. Previous links no longer work.');
    } catch (err) {
      setCloudError(err?.message || 'Could not regenerate share link.');
    } finally {
      setCloudBusy(false);
    }
  }

  async function handleCopyLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCloudError('Clipboard access blocked. Copy the link from the input field instead.');
    }
  }

  async function handleInvite(event) {
    event.preventDefault();
    const cleanEmail = inviteEmail.trim().toLowerCase();
    if (!cleanEmail) {
      setCloudError('Enter an email address to invite.');
      return;
    }
    setInviteBusy(true);
    setCloudError('');
    setCloudNotice('');
    try {
      const created = await syncEngine.inviteMemberByEmail(team.id, cleanEmail, inviteRole);
      setInvites((prev) => [created, ...prev.filter((inv) => inv.id !== created.id)]);
      setInviteEmail('');
      setCloudNotice(`Invite saved for ${cleanEmail}. Access unlocks when they sign in with that email.`);
    } catch (err) {
      setCloudError(err?.message || 'Could not send invite.');
    } finally {
      setInviteBusy(false);
    }
  }

  async function handleRoleChange(memberUserId, nextRole) {
    setCloudError('');
    try {
      const updated = await syncEngine.updateMemberRole(team.id, memberUserId, nextRole);
      setMembers((prev) =>
        prev.map((member) => (member.userId === memberUserId ? updated : member)),
      );
    } catch (err) {
      setCloudError(err?.message || 'Could not update member role.');
    }
  }

  async function handleRemoveMember(memberUserId) {
    setCloudError('');
    try {
      await syncEngine.removeMember(team.id, memberUserId);
      setMembers((prev) => prev.filter((member) => member.userId !== memberUserId));
    } catch (err) {
      setCloudError(err?.message || 'Could not remove member.');
    }
  }

  async function handleCancelInvite(inviteId) {
    setCloudError('');
    try {
      await syncEngine.cancelInvite(inviteId);
      setInvites((prev) => prev.filter((inv) => inv.id !== inviteId));
    } catch (err) {
      setCloudError(err?.message || 'Could not cancel invite.');
    }
  }

  const effectiveRoleLabel = isRevoked
    ? ROLE_LABELS.revoked
    : ROLE_LABELS[role] ?? (readOnly ? 'Viewer' : 'Member');

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-accent/35 bg-accent/10 text-accent">
              {isPrivateLocal ? (
                <Lock aria-hidden="true" className="h-5 w-5" />
              ) : (
                <Cloud aria-hidden="true" className="h-5 w-5" />
              )}
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-slate-100">
                  {isPrivateLocal ? 'Keep private on this device' : 'Cloud-synced team'}
                </h2>
                <span
                  className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                    isRevoked
                      ? 'border-loss/40 bg-loss/15 text-loss'
                      : 'border-win/40 bg-win/15 text-win'
                  }`}
                >
                  {isRevoked ? 'Disconnected' : 'Active'}
                </span>
              </div>
              <p className="mt-1 max-w-xl text-xs leading-relaxed text-muted">
                {isPrivateLocal ? (
                  <>
                    All scouting notes, rosters, hero pools, and match logs for{' '}
                    <strong className="text-slate-200">{team.name}</strong> live strictly in your
                    browser&apos;s IndexedDB. Nothing is uploaded unless you enable cloud sync.
                  </>
                ) : (
                  <>
                    <strong className="text-slate-200">{team.name}</strong> is cached locally for
                    offline Live Draft and synced through Supabase when online.
                  </>
                )}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border-subtle pt-4">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportJson}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
          >
            <Download aria-hidden="true" className="h-4 w-4" />
            {exporting ? 'Exporting...' : 'Export Team JSON'}
          </button>

          {configured && isPrivateLocal ? (
            <button
              type="button"
              disabled={cloudBusy}
              onClick={handleEnableCloudSync}
              className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-accent/50 bg-accent/10 px-4 text-sm font-semibold text-accent hover:bg-accent/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              {cloudBusy ? (
                <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
              ) : (
                <Cloud aria-hidden="true" className="h-4 w-4" />
              )}
              Enable Cloud Sync
            </button>
          ) : null}

          {exported ? (
            <span className="inline-flex items-center gap-1 text-xs font-medium text-win">
              <Check aria-hidden="true" className="h-4 w-4" />
              Downloaded JSON file
            </span>
          ) : null}
        </div>
        {exportError ? <p className="mt-2 text-xs font-medium text-loss">{exportError}</p> : null}

        {configured && isPrivateLocal && showSignIn && !isRealUser ? (
          <div className="mt-4 border-t border-border-subtle pt-4">
            <InlineSignInForm
              compact
              heading="Sign in to enable cloud sync"
              description="Cloud teams need an account so you stay the owner and can manage share links or revoke access later."
            />
          </div>
        ) : null}
      </section>

      {cloudError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-loss/50 bg-loss/10 px-3 py-2.5 text-xs text-rose-200"
        >
          <AlertCircle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-loss" />
          <span>{cloudError}</span>
        </div>
      ) : null}

      {cloudNotice ? (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-win/40 bg-win/10 px-3 py-2.5 text-xs text-emerald-100"
        >
          <Check aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-win" />
          <span>{cloudNotice}</span>
        </div>
      ) : null}

      {!configured ? (
        <section className="rounded-xl border border-dashed border-border-subtle bg-surface/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-200">Live Sharing</h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                Configure <code className="rounded bg-surface-raised px-1.5 py-0.5 text-slate-200">.env.local</code>{' '}
                (per <code className="rounded bg-surface-raised px-1.5 py-0.5 text-slate-200">supabase/README.md</code>)
                to unlock Google Docs-style share links, email invites, and live sync. Manual JSON
                export works offline anytime.
              </p>
            </div>
            <span className="rounded-md border border-border-subtle bg-surface-raised px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
              Unconfigured
            </span>
          </div>
        </section>
      ) : isPrivateLocal ? null : isOwner ? (
        <div className="space-y-4">
          <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Link2 aria-hidden="true" className="h-4 w-4 text-accent" />
                <div>
                  <h3 className="text-sm font-bold text-slate-100">Link access</h3>
                  <p className="text-xs text-muted">
                    Viewer links open with zero sign-in. Editor links require an account.
                  </p>
                </div>
              </div>
              <select
                value={team.shareMode}
                disabled={cloudBusy}
                onChange={(event) => handleAccessModeChange(event.target.value)}
                aria-label="Team share link access mode"
                className="min-h-[42px] w-full rounded-lg border border-border-subtle bg-surface-raised px-3 text-sm text-slate-100 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50 sm:w-auto"
              >
                {ACCESS_MODES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {team.shareMode !== 'cloud_private' && team.shareToken ? (
              <div className="space-y-3 border-t border-border-subtle pt-4">
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label="Share link URL"
                    onFocus={(event) => event.currentTarget.select()}
                    className="min-h-[42px] flex-1 rounded-lg border border-border-subtle bg-canvas px-3 text-xs text-slate-200 tabular-nums focus:border-accent focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    {copied ? (
                      <>
                        <Check aria-hidden="true" className="h-4 w-4" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy aria-hidden="true" className="h-4 w-4" />
                        Copy Share Link
                      </>
                    )}
                  </button>
                </div>

                {!confirmRegenerate ? (
                  <button
                    type="button"
                    disabled={cloudBusy}
                    onClick={() => setConfirmRegenerate(true)}
                    className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-medium text-muted hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                  >
                    <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                    Regenerate link
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-pick/50 bg-pick/10 p-3 text-xs text-amber-100">
                    <span>Old share links lose access immediately. Generate a new link?</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={handleRegenerateLink}
                        className="min-h-[36px] rounded-lg border border-amber-400/80 bg-amber-500/20 px-3 font-semibold text-amber-100 hover:bg-amber-500/30 disabled:opacity-50"
                      >
                        Yes, regenerate
                      </button>
                      <button
                        type="button"
                        disabled={cloudBusy}
                        onClick={() => setConfirmRegenerate(false)}
                        className="min-h-[36px] rounded-lg border border-border-subtle bg-surface px-3 font-medium text-muted hover:text-slate-100 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </section>

          <section className="space-y-4 rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users aria-hidden="true" className="h-4 w-4 text-accent" />
                <h3 className="text-sm font-bold text-slate-100">People &amp; invites</h3>
              </div>
              <button
                type="button"
                disabled={accessLoading}
                onClick={loadAccess}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-border-subtle bg-surface-raised px-2.5 text-xs font-medium text-muted hover:text-slate-100 disabled:opacity-50"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`h-3.5 w-3.5 ${accessLoading ? 'animate-spin' : ''}`}
                />
                Refresh
              </button>
            </div>

            <form onSubmit={handleInvite} className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Mail
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                />
                <input
                  type="email"
                  value={inviteEmail}
                  onChange={(event) => setInviteEmail(event.target.value)}
                  placeholder="Invite coach or analyst by email..."
                  aria-label="Invite email address"
                  disabled={inviteBusy}
                  className="min-h-[42px] w-full rounded-lg border border-border-subtle bg-canvas pl-9 pr-3 text-sm text-slate-100 placeholder:text-muted/70 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 disabled:opacity-50"
                />
              </div>
              <select
                value={inviteRole}
                onChange={(event) => setInviteRole(event.target.value)}
                aria-label="Invited member role"
                disabled={inviteBusy}
                className="min-h-[42px] rounded-lg border border-border-subtle bg-surface-raised px-3 text-sm text-slate-100 focus:border-accent focus:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
              >
                <option value="viewer">Viewer</option>
                <option value="editor">Editor</option>
              </select>
              <button
                type="submit"
                disabled={inviteBusy}
                className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-accent px-4 text-sm font-semibold text-canvas hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
              >
                {inviteBusy ? 'Inviting…' : 'Invite'}
              </button>
            </form>

            {members.length > 0 ? (
              <ul className="divide-y divide-border-subtle border-t border-border-subtle">
                {members.map((member) => {
                  const isSelfOwner = member.role === 'owner';
                  return (
                    <li
                      key={member.userId}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-100">
                          {member.email || `Anonymous viewer (${member.userId.slice(0, 6)})`}
                        </div>
                        <div className="text-xs text-muted">
                          {member.accessSource === 'owner'
                            ? 'Owner'
                            : member.accessSource === 'invite'
                              ? 'Invited by email'
                              : 'Joined via link'}
                        </div>
                      </div>

                      {isSelfOwner ? (
                        <span className="rounded-md border border-border-subtle bg-surface-raised px-2.5 py-1 text-xs font-semibold text-slate-200">
                          Owner
                        </span>
                      ) : (
                        <div className="flex items-center gap-2">
                          <select
                            value={member.role}
                            onChange={(event) => handleRoleChange(member.userId, event.target.value)}
                            aria-label={`Role for ${member.email || 'member'}`}
                            className="min-h-[36px] rounded-lg border border-border-subtle bg-surface-raised px-2.5 text-xs font-medium text-slate-100 focus:border-accent focus:outline-none"
                          >
                            <option value="viewer">Viewer</option>
                            <option value="editor">Editor</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(member.userId)}
                            aria-label={`Remove ${member.email || 'member'}`}
                            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-border-subtle bg-surface-raised text-muted hover:border-loss/60 hover:text-loss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            <Trash2 aria-hidden="true" className="h-4 w-4" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : !accessLoading ? (
              <p className="border-t border-border-subtle pt-3 text-xs text-muted">
                No other members yet. Share the link above or invite by email.
              </p>
            ) : null}

            {invites.length > 0 ? (
              <div className="space-y-2 border-t border-border-subtle pt-3">
                <h4 className="text-xs font-semibold text-muted">Pending invites</h4>
                <ul className="divide-y divide-border-subtle">
                  {invites.map((invite) => (
                    <li
                      key={invite.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div className="min-w-0">
                        <span className="truncate text-sm text-slate-200">{invite.email}</span>
                        <span className="ml-2 rounded-md border border-border-subtle bg-surface-raised px-1.5 py-0.5 text-[11px] font-medium capitalize text-muted">
                          {invite.role}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCancelInvite(invite.id)}
                        className="min-h-[34px] rounded-lg border border-border-subtle bg-surface-raised px-2.5 text-xs font-medium text-muted hover:border-loss/60 hover:text-loss focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        Cancel
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        </div>
      ) : (
        <section className="rounded-xl border border-border-subtle bg-surface p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border ${
                isRevoked
                  ? 'border-loss/40 bg-loss/10 text-loss'
                  : 'border-border-subtle bg-surface-raised text-accent'
              }`}
            >
              {isRevoked ? (
                <ShieldAlert aria-hidden="true" className="h-5 w-5" />
              ) : (
                <Eye aria-hidden="true" className="h-5 w-5" />
              )}
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-100">
                Your access: {effectiveRoleLabel}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-muted">
                {isRevoked
                  ? 'Access to this shared team was revoked or the share link was rotated. Your local copy remains readable and exportable.'
                  : role === 'editor' && !readOnly
                    ? 'You can edit scouting notes, rosters, hero pools, and match logs. Only the team owner can manage share links and members.'
                    : 'You have read-only access to this shared scouting report. Only the team owner can change sharing settings.'}
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

export default ShareTab;
