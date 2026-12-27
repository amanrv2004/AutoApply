import { useState, useEffect } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, Share2, ExternalLink, CheckCircle2 } from 'lucide-react';
import { applicationApi, groupsApi } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Badge, Skeleton } from '@/components/ui/badge';
import { StatusBadge } from '@/components/StatusBadge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { extractApiError, formatDateTime } from '@/utils';
import { HrRepliesSection } from '@/components/HrRepliesSection';

export function ApplicationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [targetGroupId, setTargetGroupId] = useState('');
  const [shareNote, setShareNote] = useState('');
  const [sharing, setSharing] = useState(false);

  const { data: groupsData } = useQuery({
    queryKey: ['groups'],
    queryFn: groupsApi.list,
    enabled: shareOpen,
  });
  const groups = groupsData?.groups || [];

  useEffect(() => {
    if (shareOpen && !targetGroupId && groups.length > 0) {
      setTargetGroupId(groups[0].id);
    }
  }, [shareOpen, targetGroupId, groups]);

  const handleShareToGroup = async () => {
    if (!app || !targetGroupId) {
      toast.error('Create or select a group first.');
      return;
    }
    setSharing(true);
    try {
      const res = await groupsApi.shareJob(targetGroupId, {
        applicationId: app._id,
        notes: shareNote.trim(),
      });
      toast.success(res.message);
      setShareOpen(false);
      setShareNote('');
      queryClient.invalidateQueries({ queryKey: ['group-detail', targetGroupId] });
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSharing(false);
    }
  };

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['application', id],
    queryFn: () => applicationApi.get(id!),
    enabled: Boolean(id),
  });

  const app = data?.application;

  useEffect(() => {
    if (app) setNotes(app.notes || '');
  }, [app]);

  const updateStatus = async (status: string) => {
    if (!app) return;
    try {
      await applicationApi.updateStatus(app._id, { emailStatus: status });
      toast.success(`Status updated to ${status}`);
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      queryClient.invalidateQueries({ queryKey: ['applications'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const saveNotes = async () => {
    if (!app) return;
    setSavingNotes(true);
    try {
      await applicationApi.updateStatus(app._id, { notes });
      toast.success('Notes saved.');
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSavingNotes(false);
    }
  };

  if (isLoading) return <Skeleton className="h-72 w-full" />;
  if (!app) {
    return (
      <Card className="p-10 text-center">
        <p>Application not found.</p>
        <Button className="mt-4" onClick={() => navigate('/applications')}>
          Back
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Button variant="ghost" size="sm" className="-ml-3 mb-2" onClick={() => navigate('/applications')}>
            <ArrowLeft className="h-4 w-4" />
            All applications
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold tracking-tight text-foreground">
              {app.jobTitle} at {app.companyName}
            </h1>
            <StatusBadge status={app.emailStatus} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {app.applicationChannel === 'form' ? 'Applied via Google Form / Portal' : `Recipient: ${app.recipientEmail || '—'}`} · Match score:{' '}
            {app.matchScore !== null ? `${app.matchScore}/100` : '—'} · Updated{' '}
            {formatDateTime(app.updatedAt)}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {app.portalUrl && (
            <a href={app.portalUrl} target="_blank" rel="noreferrer">
              <Button variant="outline" size="sm">
                <ExternalLink className="h-4 w-4" />
                Open form
              </Button>
            </a>
          )}
          <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>
            <Share2 className="h-4 w-4" />
            Share to group
          </Button>
          {app.applicationChannel !== 'form' && (
            <>
              <Button variant="outline" size="sm" onClick={() => navigate(`/applications/${app._id}/analysis`)}>
                View analysis
              </Button>
              <Button size="sm" onClick={() => navigate(`/applications/${app._id}/preview`)}>
                {app.emailStatus === 'Sent' ? 'View sent email' : 'Open email editor'}
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Prominent confirmation bar for Google Form / Portal applications */}
      {app.applicationChannel === 'form' && app.emailStatus === 'Form Pending' && (
        <Card className="flex flex-wrap items-center justify-between gap-4 border-amber-200 bg-amber-50/70 p-5 dark:border-amber-900/60 dark:bg-amber-950/30">
          <div>
            <p className="text-sm font-semibold text-amber-950 dark:text-amber-200">
              Finish submitting this Google Form?
            </p>
            <p className="mt-0.5 text-xs text-amber-900/80 dark:text-amber-200/80">
              Once you submit the form in Google Forms, confirm below so your dashboard records it
              as applied.
            </p>
          </div>
          <Button onClick={() => updateStatus('Applied via Form')}>
            <CheckCircle2 className="h-4 w-4" />
            I submitted this form
          </Button>
        </Card>
      )}

      {/* Quick status buttons */}
      <div className="flex flex-wrap gap-2">
        {['Response Received', 'Interview Scheduled', 'Follow-up Required', 'Rejected'].map((s) => (
          <Button
            key={s}
            size="sm"
            variant={app.emailStatus === s ? 'default' : 'outline'}
            onClick={() => updateStatus(s)}
          >
            Mark as {s}
          </Button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Card className="p-6 lg:col-span-2 space-y-3">
          {app.applicationChannel === 'form' ? (
            <>
              <h2 className="text-base font-semibold">Short JD summary</h2>
              <div className="rounded-lg bg-muted/40 p-4 text-sm whitespace-pre-wrap leading-relaxed text-foreground">
                {app.shortJd || 'No Short JD saved for this Google Form application.'}
              </div>
              {app.portalUrl && (
                <p className="text-xs text-muted-foreground break-all">
                  Form URL:{' '}
                  <a
                    href={app.portalUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-primary underline"
                  >
                    {app.portalUrl}
                  </a>
                </p>
              )}
            </>
          ) : (
            <>
              <h2 className="text-base font-semibold">Email content</h2>
              <p className="text-sm font-medium text-foreground">
                Subject: {app.finalSubject || app.generatedSubject || '—'}
              </p>
              <div className="rounded-lg bg-muted/40 p-4 text-sm whitespace-pre-wrap leading-relaxed text-foreground">
                {app.finalBody || app.generatedBody || 'No email body generated yet.'}
              </div>
              {app.gmailMessageId && (
                <p className="text-xs text-muted-foreground">
                  Gmail Message ID: <code className="font-mono">{app.gmailMessageId}</code> · Sent{' '}
                  {formatDateTime(app.sentAt)}
                </p>
              )}
            </>
          )}
        </Card>

        <div className="space-y-5">
          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold">Skills snapshot</h3>
            <div className="flex flex-wrap gap-1.5">
              {app.matchedSkills?.map((s) => (
                <Badge key={s} variant="success">
                  {s}
                </Badge>
              ))}
              {app.missingSkills?.map((s) => (
                <Badge key={s} variant="destructive">
                  {s}
                </Badge>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h3 className="text-sm font-semibold">Notes</h3>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add recruiter reply details, interview dates, follow-up reminders..."
              className="min-h-[120px]"
            />
            <Button size="sm" onClick={saveNotes} disabled={savingNotes}>
              {savingNotes ? 'Saving...' : 'Save notes'}
            </Button>
          </Card>
        </div>
      </div>

      {/* HR Replies linked to this specific application */}
      <HrRepliesSection
        applicationId={app._id}
        title="HR replies for this application"
        description="Emails received on this application thread or from this recruiter appear here."
        compact
      />

      {/* Share Application to Friends Group */}
      <ConfirmDialog
        open={shareOpen}
        title="Share this job to a group"
        description="Your friends will be able to apply using their own resume and Gmail."
        confirmLabel={sharing ? 'Sharing...' : 'Share job'}
        loading={sharing}
        onConfirm={handleShareToGroup}
        onCancel={() => setShareOpen(false)}
      >
        {groups.length === 0 ? (
          <div className="space-y-3 text-sm">
            <p className="text-muted-foreground">You haven&apos;t created or joined any group yet.</p>
            <Button size="sm" onClick={() => navigate('/groups')}>
              Create a group
            </Button>
          </div>
        ) : (
          <div className="space-y-3 text-sm">
            <div>
              <Label className="text-xs">Choose group</Label>
              <select
                value={targetGroupId}
                onChange={(e) => setTargetGroupId(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
              >
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.memberCount} members)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">Note for friends (optional)</Label>
              <Input
                className="mt-1"
                placeholder="e.g. Good opening for MERN developers!"
                value={shareNote}
                onChange={(e) => setShareNote(e.target.value)}
              />
            </div>
          </div>
        )}
      </ConfirmDialog>
    </div>
  );
}
