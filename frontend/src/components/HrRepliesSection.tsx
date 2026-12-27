import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Inbox,
  RefreshCw,
  Plus,
  X,
  Search,
  MailOpen,
  ExternalLink,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import { gmailApi, inboxApi } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Badge, Skeleton } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { extractApiError, formatDateTime, isValidEmailClient } from '@/utils';
import type { HrMessageItem } from '@/types';

export function HrRepliesSection({
  title = 'Tracked HR emails & replies',
  description = 'Add HR or recruiter email addresses below. When they email you, their messages show up right here.',
  applicationId,
  compact = false,
}: {
  title?: string;
  description?: string;
  applicationId?: string;
  compact?: boolean;
}) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  const [newEmail, setNewEmail] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [adding, setAdding] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [search, setSearch] = useState('');
  const [filterEmail, setFilterEmail] = useState('');
  const [selectedMsg, setSelectedMsg] = useState<HrMessageItem | null>(null);
  const [emailToRemove, setEmailToRemove] = useState<string | null>(null);
  const [removingEmail, setRemovingEmail] = useState(false);
  const [msgToDelete, setMsgToDelete] = useState<HrMessageItem | null>(null);
  const [deletingMsg, setDeletingMsg] = useState(false);
  const autoSyncedRef = useRef(false);

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['inbox', applicationId || '', filterEmail, search],
    queryFn: () =>
      inboxApi.list({
        applicationId: applicationId || undefined,
        email: filterEmail || undefined,
        search: search || undefined,
      }),
  });

  const handleAddTracked = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newEmail.trim().toLowerCase();
    if (!isValidEmailClient(cleaned)) {
      toast.error('Enter a valid HR email address.');
      return;
    }
    setAdding(true);
    try {
      const res = await inboxApi.addTrackedEmail({ email: cleaned, label: newLabel.trim() });
      toast.success(res.message);
      if ((res as any).syncWarning) {
        toast.warning((res as any).syncWarning);
      }
      setNewEmail('');
      setNewLabel('');
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setAdding(false);
    }
  };

  const handleRemoveTracked = async () => {
    if (!emailToRemove) return;
    setRemovingEmail(true);
    try {
      const res = await inboxApi.removeTrackedEmail(emailToRemove);
      toast.success(res.message);
      if (filterEmail === emailToRemove) setFilterEmail('');
      setEmailToRemove(null);
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setRemovingEmail(false);
    }
  };

  const handleDeleteMessage = async () => {
    if (!msgToDelete) return;
    setDeletingMsg(true);
    try {
      const res = await inboxApi.deleteMessage(msgToDelete._id);
      toast.success(res.message);
      if (selectedMsg?._id === msgToDelete._id) setSelectedMsg(null);
      setMsgToDelete(null);
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['inbox'] });
    } catch (err) {
      toast.error(extractApiError(err, 'Could not delete reply.').message);
    } finally {
      setDeletingMsg(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await inboxApi.sync();
      toast.success(res.message);
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
    } catch (err) {
      toast.error(extractApiError(err, 'Sync failed.').message);
    } finally {
      setSyncing(false);
    }
  };

  const handleReconnect = async () => {
    try {
      const { authUrl } = await gmailApi.connect();
      window.location.href = authUrl;
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleSelectMessage = async (msg: HrMessageItem) => {
    setSelectedMsg(msg);
    if (!msg.isRead) {
      try {
        await inboxApi.markRead(msg._id, true);
        queryClient.invalidateQueries({ queryKey: ['inbox'] });
      } catch {
        // non-blocking
      }
    }
  };

  const messages = data?.messages || [];
  const tracked = data?.trackedEmails || [];
  const autoTracked = data?.autoTrackedEmails || [];
  const needsReconnect = data && data.gmailConnected && !data.hasReadScope;

  // Auto-sync once quietly when the user opens Profile or HR Replies with read access
  useEffect(() => {
    if (
      !autoSyncedRef.current &&
      data?.gmailConnected &&
      data?.hasReadScope &&
      !applicationId &&
      !syncing
    ) {
      autoSyncedRef.current = true;
      inboxApi
        .sync()
        .then((res) => {
          if (res.newMessages > 0) {
            toast.success(res.message);
            refetch();
            queryClient.invalidateQueries({ queryKey: ['applications'] });
          }
        })
        .catch(() => {
          // Silent background sync; user can click Sync replies manually
        });
    }
  }, [data?.gmailConnected, data?.hasReadScope, applicationId, syncing, refetch, queryClient]);

  return (
    <Card className="p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-foreground">{title}</h2>
            {data && data.unreadCount > 0 && (
              <Badge variant="indigo">{data.unreadCount} unread</Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{description}</p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={handleSync}
          disabled={syncing || !data?.gmailConnected || !data?.hasReadScope}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
          {syncing ? 'Syncing...' : 'Sync replies'}
        </Button>
      </div>

      {/* Reconnect prompt if existing token lacks gmail.readonly */}
      {data && !data.gmailConnected && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Connect your Gmail account to automatically sync HR replies.</span>
          </div>
          <Button size="sm" variant="outline" onClick={() => navigate('/gmail')}>
            Connect Gmail
          </Button>
        </div>
      )}

      {needsReconnect && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/80 p-3.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              Your Gmail connection currently only has send permission. Reconnect once to grant
              read-only access (<code>gmail.readonly</code>) strictly for emails from your tracked
              HR addresses and sent applications.
            </span>
          </div>
          <Button size="sm" onClick={handleReconnect}>
            Reconnect Gmail
          </Button>
        </div>
      )}

      {/* Add HR Email ID form (hidden in per-application view) */}
      {!applicationId && (
        <div className="space-y-3 border-t border-border pt-4">
          <form onSubmit={handleAddTracked} className="flex flex-col gap-2 sm:flex-row">
            <Input
              type="email"
              placeholder="hr@company.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="sm:flex-1"
            />
            <Input
              placeholder="Company / label (optional)"
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              className="sm:w-52"
            />
            <Button type="submit" disabled={adding} size="default">
              <Plus className="h-4 w-4" />
              {adding ? 'Adding...' : 'Add email'}
            </Button>
          </form>

          {/* Tracked Email Chips */}
          {(tracked.length > 0 || autoTracked.length > 0) && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterEmail('')}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                  !filterEmail
                    ? 'border-primary bg-secondary text-primary'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground'
                }`}
              >
                All ({messages.length})
              </button>
              {tracked.map((t) => (
                <span
                  key={t.email}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                    filterEmail === t.email
                      ? 'border-primary bg-secondary text-primary'
                      : 'border-border bg-card text-foreground'
                  }`}
                >
                  <button type="button" onClick={() => setFilterEmail(t.email)}>
                    {t.label ? `${t.label} (${t.email})` : t.email}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEmailToRemove(t.email)}
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Remove ${t.email}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              {autoTracked
                .filter((a) => !tracked.some((t) => t.email === a.email))
                .slice(0, compact ? 5 : 15)
                .map((a) => (
                  <button
                    key={a.email}
                    type="button"
                    onClick={() => setFilterEmail(a.email)}
                    className={`rounded-full border border-dashed px-2.5 py-1 text-xs transition-colors ${
                      filterEmail === a.email
                        ? 'border-primary bg-secondary text-primary'
                        : 'border-border text-muted-foreground hover:text-foreground'
                    }`}
                    title={`Auto-tracked from application to ${a.companyName}`}
                  >
                    {a.email}
                  </button>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Search bar */}
      {!compact && (
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search HR replies by sender, subject, or content..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}

      {/* Messages List + Reader */}
      {isLoading ? (
        <Skeleton className="h-32 w-full" />
      ) : messages.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border py-10 text-center">
          <Inbox className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-2 text-sm font-medium text-foreground">No HR emails synced yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {data?.hasReadScope
              ? 'Click "Sync replies" to check Gmail for messages from your tracked addresses.'
              : 'Reconnect Gmail with read permission to display replies from your tracked HR emails.'}
          </p>
        </div>
      ) : (
        <div className={`grid grid-cols-1 gap-4 ${compact ? '' : 'lg:grid-cols-5'}`}>
          <div
            className={`divide-y divide-border rounded-xl border border-border overflow-hidden ${
              compact ? '' : 'lg:col-span-2 max-h-[520px] overflow-y-auto'
            }`}
          >
            {messages.map((msg) => {
              const active = selectedMsg?._id === msg._id;
              return (
                <button
                  key={msg._id}
                  type="button"
                  onClick={() => handleSelectMessage(msg)}
                  className={`w-full px-4 py-3.5 text-left transition-colors hover:bg-muted/60 ${
                    active ? 'bg-secondary/60' : 'bg-card'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        {!msg.isRead && (
                          <span className="h-2 w-2 shrink-0 rounded-full bg-primary" />
                        )}
                        <p className="truncate text-sm font-semibold text-foreground">
                          {msg.fromName || msg.fromEmail}
                        </p>
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{msg.fromEmail}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="text-[11px] text-muted-foreground">
                        {formatDateTime(msg.receivedAt)}
                      </span>
                      <span
                        role="button"
                        tabIndex={0}
                        title="Delete reply"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMsgToDelete(msg);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.stopPropagation();
                            setMsgToDelete(msg);
                          }
                        }}
                        className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>
                  <p className="mt-1.5 truncate text-xs font-medium text-foreground">
                    {msg.subject}
                  </p>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{msg.snippet}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.matchedBy === 'tracked' && (
                      <Badge variant="success">Tracked sender</Badge>
                    )}
                    {msg.applicationId && (
                      <Badge variant="indigo">
                        {msg.applicationId.companyName} · {msg.applicationId.jobTitle}
                      </Badge>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {selectedMsg && (
            <div
              className={`rounded-xl border border-border bg-background/40 p-5 space-y-4 ${
                compact ? '' : 'lg:col-span-3'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                <div className="space-y-1">
                  <h3 className="text-base font-semibold text-foreground">{selectedMsg.subject}</h3>
                  <p className="text-xs text-muted-foreground">
                    From:{' '}
                    <span className="font-medium text-foreground">
                      {selectedMsg.fromName
                        ? `${selectedMsg.fromName} <${selectedMsg.fromEmail}>`
                        : selectedMsg.fromEmail}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Received: {formatDateTime(selectedMsg.receivedAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {selectedMsg.applicationId && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => navigate(`/applications/${selectedMsg.applicationId!._id}`)}
                    >
                      View application <ExternalLink className="h-3 w-3" />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive hover:text-destructive"
                    title="Delete reply"
                    onClick={() => setMsgToDelete(selectedMsg)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                  {compact && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedMsg(null)}
                      aria-label="Close message"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="whitespace-pre-wrap text-sm leading-relaxed text-foreground max-h-[380px] overflow-y-auto">
                {selectedMsg.bodyText || selectedMsg.snippet}
              </div>
            </div>
          )}

          {!selectedMsg && !compact && (
            <div className="hidden lg:flex lg:col-span-3 flex-col items-center justify-center rounded-xl border border-dashed border-border p-10 text-center text-muted-foreground">
              <MailOpen className="h-8 w-8" />
              <p className="mt-2 text-sm">Select an email to read the full HR response.</p>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(msgToDelete)}
        title="Delete this HR reply?"
        description={`Remove "${msgToDelete?.subject || 'this message'}" from AutoApply AI? Your original email stays safe in Gmail.`}
        confirmLabel={deletingMsg ? 'Deleting...' : 'Delete reply'}
        destructive
        loading={deletingMsg}
        onConfirm={handleDeleteMessage}
        onCancel={() => setMsgToDelete(null)}
      />

      <ConfirmDialog
        open={Boolean(emailToRemove)}
        title="Stop tracking this email?"
        description={`Are you sure you want to remove ${emailToRemove} from your tracked HR email list?`}
        confirmLabel={removingEmail ? 'Removing...' : 'Remove email'}
        destructive
        loading={removingEmail}
        onConfirm={handleRemoveTracked}
        onCancel={() => setEmailToRemove(null)}
      />
    </Card>
  );
}
