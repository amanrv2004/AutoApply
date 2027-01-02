import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Paperclip, X, Loader2, CheckCircle2, ArrowLeft } from 'lucide-react';
import { aiApi, emailApi, resumeApi } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { SetupNotice } from '@/components/SetupNotice';
import { CachedJdImagesCard } from '@/components/CachedJdImagesCard';
import { deleteCachedJdImagesForApplication } from '@/utils/jdImageCache';
import { countWords, extractApiError, formatBytes, isValidEmailClient } from '@/utils';

export function EmailPreviewPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachResume, setAttachResume] = useState(true);
  const [resumeId, setResumeId] = useState<string>('');
  const [hydrated, setHydrated] = useState(false);

  const [savingDraft, setSavingDraft] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [sending, setSending] = useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [changeResumeOpen, setChangeResumeOpen] = useState(false);
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenTone, setRegenTone] = useState<'professional' | 'enthusiastic' | 'concise'>('professional');
  const [regenGreeting, setRegenGreeting] = useState('');
  const [regenInstructions, setRegenInstructions] = useState('');

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['email-preview', id],
    queryFn: () => emailApi.preview(id!),
    enabled: Boolean(id),
  });

  const { data: resumesData } = useQuery({
    queryKey: ['resumes'],
    queryFn: () => resumeApi.list(),
    staleTime: 30 * 60 * 1000,
  });

  const preview = data?.preview;
  const resumes = resumesData?.resumes || [];

  useEffect(() => {
    if (preview && !hydrated) {
      setTo(preview.to || '');
      setSubject(preview.subject || '');
      setBody(preview.body || '');
      setAttachResume(preview.attachResume !== false);
      setResumeId(preview.resume?.id || '');
      setHydrated(true);
    }
  }, [preview, hydrated]);

  const activeResume =
    resumes.find((r) => r.id === resumeId) || preview?.resume || null;

  const handleSaveDraft = async () => {
    if (!id) return;
    setSavingDraft(true);
    try {
      await emailApi.saveDraft({
        applicationId: id,
        recipientEmail: to.trim(),
        finalSubject: subject,
        finalBody: body,
        resumeId: resumeId || null,
        attachResume,
      });
      toast.success('Draft saved.');
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSavingDraft(false);
    }
  };

  const handleRegenerate = async () => {
    if (!id) return;
    setRegenerating(true);
    try {
      const res = await aiApi.regenerateEmail({
        applicationId: id,
        tone: regenTone,
        greeting: regenGreeting || undefined,
        customInstructions: regenInstructions || undefined,
      });
      setSubject(res.email.subject);
      setBody(res.email.body);
      setRegenOpen(false);
      toast.success(`Email regenerated (${res.email.wordCount} words).`);
    } catch (err) {
      toast.error(extractApiError(err, 'Regeneration failed.').message);
    } finally {
      setRegenerating(false);
    }
  };

  const validateBeforeConfirm = () => {
    if (!to.trim() || !isValidEmailClient(to.trim())) {
      toast.error('Enter a valid recruiter email address before sending.');
      return;
    }
    if (!subject.trim()) {
      toast.error('Email subject cannot be empty.');
      return;
    }
    if (body.trim().length < 20) {
      toast.error('Email body is too short.');
      return;
    }
    if (!preview?.gmailConnected) {
      toast.error('Connect your Gmail account before sending.');
      return;
    }
    if (attachResume && !activeResume) {
      toast.error('Select a resume to attach, or remove the attachment.');
      return;
    }
    setConfirmSendOpen(true);
  };

  const handleConfirmedSend = async () => {
    if (!id || sending) return;
    setSending(true);
    try {
      const res = await emailApi.send({
        applicationId: id,
        recipientEmail: to.trim(),
        subject: subject.trim(),
        body,
        resumeId: activeResume?.id || null,
        attachResume,
        userApproved: true,
      });
      setConfirmSendOpen(false);
      await deleteCachedJdImagesForApplication(id);
      toast.success(`Email sent via Gmail (ID: ${res.delivery.messageId}). JD image cleared from browser.`);
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      await refetch();
      navigate(`/applications/${id}`);
    } catch (err) {
      setConfirmSendOpen(false);
      toast.error(extractApiError(err, 'Gmail failed to send the email.').message);
      await refetch();
    } finally {
      setSending(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-[460px] w-full" />
      </div>
    );
  }

  if (!preview) {
    return (
      <Card className="p-10 text-center">
        <p className="font-medium">Application email not found.</p>
        <Button className="mt-4" onClick={() => navigate('/applications')}>
          Back to applications
        </Button>
      </Card>
    );
  }

  const alreadySent = preview.emailStatus === 'Sent';

  return (
    <div className="space-y-6">
      {/* Header matching FFigma.pdf Page 5 */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Review your email</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Nothing is sent until you confirm.
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => navigate(`/applications/${id}/analysis`)}>
          <ArrowLeft className="h-4 w-4" />
          Back to analysis
        </Button>
      </div>

      {!preview.gmailConnected && !alreadySent && (
        <SetupNotice
          title="Gmail is not connected yet"
          message="Connect your Gmail account via Google OAuth 2.0 before sending this application email. You can still edit and save this draft."
          actionTo="/gmail"
          actionLabel="Connect Gmail in Gmail Integration →"
        />
      )}

      {preview.lastError && !alreadySent && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <strong>Previous send error:</strong> {preview.lastError}
        </div>
      )}

      {alreadySent && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>
            This application email was sent via Gmail (Message ID:{' '}
            <code className="font-mono text-xs">{preview.gmailMessageId}</code>).
          </span>
        </div>
      )}

      {/* Single Compose Card matching FFigma.pdf Page 5 */}
      {!alreadySent && <CachedJdImagesCard applicationId={id} status={preview.emailStatus} />}
      <Card className="overflow-hidden">
        {/* Header Rows: From / To / Subject */}
        <div className="divide-y divide-border px-6">
          <div className="flex items-center gap-4 py-3.5 text-sm">
            <span className="w-16 shrink-0 text-muted-foreground">From</span>
            <span className="font-medium text-foreground">
              {preview.from || (
                <Link to="/gmail" className="text-primary underline">
                  Connect Gmail account
                </Link>
              )}
            </span>
          </div>

          <div className="flex items-center gap-4 py-2 text-sm">
            <label htmlFor="email-to" className="w-16 shrink-0 text-muted-foreground">
              To
            </label>
            <Input
              id="email-to"
              type="email"
              disabled={alreadySent}
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="hr@company.com"
              className="border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
          </div>

          <div className="flex items-center gap-4 py-2 text-sm">
            <label htmlFor="email-subject" className="w-16 shrink-0 text-muted-foreground">
              Subject
            </label>
            <Input
              id="email-subject"
              disabled={alreadySent}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Application for Role – Your Name"
              className="border-0 bg-transparent px-0 font-medium shadow-none focus-visible:ring-0"
            />
          </div>
        </div>

        {/* Editable Email Body */}
        <div className="border-t border-border px-6 py-5 space-y-5">
          <Textarea
            disabled={alreadySent}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="min-h-[300px] resize-y border-0 bg-transparent p-0 text-[15px] leading-relaxed shadow-none focus-visible:ring-0"
            placeholder="Write or regenerate your personalized email here..."
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Attachment Pill matching FFigma.pdf Page 5 */}
            {attachResume && activeResume ? (
              <div className="inline-flex items-center gap-2 rounded-lg border border-border bg-background px-3.5 py-2 text-xs font-medium text-foreground">
                <Paperclip className="h-3.5 w-3.5 text-muted-foreground" />
                <span>
                  {activeResume.originalFilename}, {formatBytes(activeResume.fileSize)}
                </span>
                {!alreadySent && (
                  <button
                    type="button"
                    onClick={() => setAttachResume(false)}
                    className="ml-1 text-muted-foreground hover:text-destructive"
                    aria-label="Remove attachment"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">
                No resume attached.{' '}
                {!alreadySent && (
                  <button
                    type="button"
                    onClick={() => {
                      setAttachResume(true);
                      if (!resumeId) setChangeResumeOpen(true);
                    }}
                    className="font-medium text-primary hover:underline"
                  >
                    Attach resume
                  </button>
                )}
              </div>
            )}

            <span className="text-xs text-muted-foreground">{countWords(body)} words</span>
          </div>

          {/* Action Bar matching FFigma.pdf Page 5 */}
          {!alreadySent && (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button
                size="lg"
                onClick={validateBeforeConfirm}
                disabled={sending}
                className="font-semibold tracking-wide"
              >
                {sending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    SENDING...
                  </>
                ) : (
                  'SEND APPLICATION EMAIL'
                )}
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={handleSaveDraft}
                disabled={savingDraft}
              >
                {savingDraft ? 'Saving...' : 'Save draft'}
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => setRegenOpen(true)}
                disabled={regenerating}
              >
                Regenerate
              </Button>
              <Button
                size="lg"
                variant="outline"
                onClick={() => setChangeResumeOpen(true)}
              >
                Change resume
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Final Explicit Confirmation Modal */}
      <ConfirmDialog
        open={confirmSendOpen}
        title="Confirm sending application email"
        description="Please review the recipient and attachment carefully. Once confirmed, Gmail will send this email immediately."
        confirmLabel="Yes, send email now"
        loading={sending}
        onConfirm={handleConfirmedSend}
        onCancel={() => setConfirmSendOpen(false)}
      >
        <div className="space-y-1.5 rounded-lg bg-muted/60 p-3 text-xs">
          <p>
            <span className="text-muted-foreground">From:</span>{' '}
            <span className="font-medium text-foreground">{preview.from}</span>
          </p>
          <p>
            <span className="text-muted-foreground">To:</span>{' '}
            <span className="font-medium text-foreground">{to}</span>
          </p>
          <p>
            <span className="text-muted-foreground">Subject:</span>{' '}
            <span className="font-medium text-foreground">{subject}</span>
          </p>
          <p>
            <span className="text-muted-foreground">Attachment:</span>{' '}
            <span className="font-medium text-foreground">
              {attachResume && activeResume ? activeResume.originalFilename : 'None'}
            </span>
          </p>
        </div>
      </ConfirmDialog>

      {/* Regenerate Dialog */}
      <ConfirmDialog
        open={regenOpen}
        title="Regenerate email with AI"
        description="Customize the tone or greeting before generating a fresh draft."
        confirmLabel={regenerating ? 'Regenerating...' : 'Regenerate email'}
        loading={regenerating}
        onConfirm={handleRegenerate}
        onCancel={() => setRegenOpen(false)}
      >
        <div className="space-y-3 text-sm">
          <div>
            <label className="text-xs font-medium text-muted-foreground">Tone</label>
            <select
              value={regenTone}
              onChange={(e) => setRegenTone(e.target.value as any)}
              className="mt-1 h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
            >
              <option value="professional">Professional</option>
              <option value="enthusiastic">Enthusiastic</option>
              <option value="concise">Concise</option>
            </select>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">
              Custom greeting (optional)
            </label>
            <Input
              className="mt-1"
              placeholder="Dear Hiring Team,"
              value={regenGreeting}
              onChange={(e) => setRegenGreeting(e.target.value)}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground">
              Additional instruction (optional)
            </label>
            <Input
              className="mt-1"
              placeholder="Highlight my React internship more strongly"
              value={regenInstructions}
              onChange={(e) => setRegenInstructions(e.target.value)}
            />
          </div>
        </div>
      </ConfirmDialog>

      {/* Change Resume Modal */}
      <ConfirmDialog
        open={changeResumeOpen}
        title="Select resume attachment"
        description="Choose which original resume file to attach to this application email."
        confirmLabel="Use selected resume"
        onConfirm={() => {
          setAttachResume(true);
          setChangeResumeOpen(false);
        }}
        onCancel={() => setChangeResumeOpen(false)}
      >
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {resumes.length === 0 && (
            <p className="text-xs text-muted-foreground">No resumes uploaded yet.</p>
          )}
          {resumes.map((r) => (
            <label
              key={r.id}
              className={`flex cursor-pointer items-center justify-between rounded-lg border p-3 text-xs ${
                resumeId === r.id ? 'border-primary bg-secondary/50' : 'border-border'
              }`}
            >
              <span className="flex items-center gap-2 font-medium text-foreground">
                <input
                  type="radio"
                  name="resume-choice"
                  checked={resumeId === r.id}
                  onChange={() => setResumeId(r.id)}
                  className="accent-primary"
                />
                {r.originalFilename}
                {r.isDefault && <span className="text-primary">(default)</span>}
              </span>
              <span className="text-muted-foreground">{formatBytes(r.fileSize)}</span>
            </label>
          ))}
        </div>
      </ConfirmDialog>
    </div>
  );
}
