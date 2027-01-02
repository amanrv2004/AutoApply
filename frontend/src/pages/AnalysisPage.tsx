import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AlertTriangle, ExternalLink, Loader2, Plus, X } from 'lucide-react';
import { aiApi, applicationApi, jobApi } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, Skeleton } from '@/components/ui/badge';
import { Input, Label } from '@/components/ui/input';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { CachedJdImagesCard } from '@/components/CachedJdImagesCard';
import { deleteCachedJdImagesForApplication } from '@/utils/jdImageCache';
import { extractApiError } from '@/utils';

export function AnalysisPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user, setUser } = useAuth();

  const [editOpen, setEditOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [updatingSkills, setUpdatingSkills] = useState(false);
  const [customSkill, setCustomSkill] = useState('');
  const [saveToResume, setSaveToResume] = useState(false);
  const [form, setForm] = useState({
    companyName: '',
    jobTitle: '',
    recipientEmail: '',
    recruiterName: '',
    jobLocation: '',
    employmentType: '',
    experienceRequirements: '',
    salary: '',
  });

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['application', id],
    queryFn: () => applicationApi.get(id!),
    enabled: Boolean(id),
  });

  const app = data?.application;
  const job = data?.job;
  const recruiter = data?.recruiter;

  const openEditModal = () => {
    if (!app) return;
    setForm({
      companyName: app.companyName || '',
      jobTitle: app.jobTitle || '',
      recipientEmail: app.recipientEmail || '',
      recruiterName: app.recruiterName || '',
      jobLocation: job?.jobLocation || '',
      employmentType: job?.employmentType || '',
      experienceRequirements: job?.experienceRequirements || '',
      salary: job?.salary || '',
    });
    setEditOpen(true);
  };

  const handleSaveDetails = async () => {
    if (!app) return;
    try {
      await applicationApi.update(app._id, {
        companyName: form.companyName,
        jobTitle: form.jobTitle,
        recipientEmail: form.recipientEmail,
        recruiterName: form.recruiterName,
      });
      if (job?.id) {
        await jobApi.update(job.id, {
          companyName: form.companyName,
          jobTitle: form.jobTitle,
          hrEmail: form.recipientEmail,
          hrName: form.recruiterName,
          jobLocation: form.jobLocation,
          employmentType: form.employmentType,
          experienceRequirements: form.experienceRequirements,
          salary: form.salary,
        });
      }
      toast.success('Details updated.');
      setEditOpen(false);
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['applications'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleSelectDetectedEmail = async (email: string, name?: string) => {
    if (!app) return;
    try {
      await applicationApi.update(app._id, {
        recipientEmail: email,
        ...(name ? { recruiterName: name } : {}),
      });
      toast.success(`Recipient set to ${email}`);
      await refetch();
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleUpdateSkills = async (
    action: 'add' | 'add_all_missing' | 'remove',
    skills?: string[]
  ) => {
    if (!app || updatingSkills) return;
    setUpdatingSkills(true);
    try {
      const res = await applicationApi.updateSkills(app._id, {
        action,
        skills,
        saveToResume: action === 'remove' ? false : saveToResume,
      });
      queryClient.setQueryData(['application', app._id], (prev: any) =>
        prev ? { ...prev, application: res.application } : prev
      );
      if (res.savedToResume) {
        queryClient.invalidateQueries({ queryKey: ['resumes'] });
      }
      if (res.updatedUserSkills && user) {
        setUser({ ...user, skills: res.updatedUserSkills });
      }
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      if (action === 'add_all_missing') {
        toast.success(
          res.savedToResume
            ? 'All missing skills added and saved to your profile & resume.'
            : 'All missing skills added to this application.'
        );
      } else if (action === 'add') {
        const label = skills?.join(', ') || 'Skill';
        toast.success(
          res.savedToResume
            ? `Added "${label}" and saved to your profile & resume.`
            : `Added "${label}" to this application.`
        );
        setCustomSkill('');
      } else {
        toast.success(`Removed "${skills?.join(', ') || 'skill'}" from added skills.`);
      }
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to update skills.').message);
    } finally {
      setUpdatingSkills(false);
    }
  };

  const handleAddCustomSkill = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = customSkill.trim();
    if (!trimmed) return;
    handleUpdateSkills('add', [trimmed]);
  };

  const handleGenerateEmail = async () => {
    if (!app) return;
    setGenerating(true);
    try {
      await aiApi.generateEmail({ applicationId: app._id });
      toast.success('Personalized email draft generated!');
      queryClient.invalidateQueries({ queryKey: ['application', app._id] });
      navigate(`/applications/${app._id}/preview`);
    } catch (err) {
      toast.error(extractApiError(err, 'Email generation failed.').message);
    } finally {
      setGenerating(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-9 w-80" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (!app) {
    return (
      <Card className="p-10 text-center">
        <p className="font-medium text-foreground">Application not found.</p>
        <Button className="mt-4" onClick={() => navigate('/applications')}>
          Back to applications
        </Button>
      </Card>
    );
  }

  const breakdown = app.scoreBreakdown;
  const detectedEmails = recruiter?.detectedEmails || [];

  return (
    <div className="space-y-6">
      {/* Header matching FFigma.pdf Page 4 */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">
          {app.jobTitle} at {app.companyName}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Check these details before generating your email.
        </p>
      </div>

      {/* Portal-only warning */}
      {job?.isPortalOnly && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div className="space-y-1">
            <p className="font-medium">This job appears to use an online application portal</p>
            <p className="text-xs opacity-90">
              No direct recruiter email was detected. Verify whether you should apply through the
              portal link instead of emailing.
            </p>
            {job.portalUrls?.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pt-1.5">
                {job.portalUrls.map((url) => (
                  <div key={url} className="inline-flex flex-wrap items-center gap-2">
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 underline dark:text-indigo-300"
                    >
                      {url} <ExternalLink className="h-3 w-3" />
                    </a>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={async () => {
                        try {
                          await applicationApi.update(app._id, {
                            portalUrl: url,
                            applicationChannel: 'form',
                          });
                          await applicationApi.updateStatus(app._id, {
                            emailStatus: 'Applied via Form',
                          });
                          await deleteCachedJdImagesForApplication(app._id);
                          toast.success('Recorded as Applied via Form! JD image cleared from browser.');
                          window.open(url, '_blank', 'noopener,noreferrer');
                          await refetch();
                        } catch (err) {
                          toast.error(extractApiError(err).message);
                        }
                      }}
                    >
                      Open &amp; mark applied
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Multiple detected recruiter emails picker */}
      {detectedEmails.length > 1 && (
        <Card className="p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Multiple recruiter emails detected — choose intended recipient
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {detectedEmails.map((item) => {
              const selected =
                item.email.toLowerCase() === (app.recipientEmail || '').toLowerCase();
              return (
                <button
                  key={item.email}
                  onClick={() => handleSelectDetectedEmail(item.email, item.name)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? 'border-primary bg-secondary text-primary'
                      : 'border-border bg-card text-foreground hover:bg-muted'
                  }`}
                >
                  {item.email}
                  {item.name ? ` (${item.name})` : ''}
                </button>
              );
            })}
          </div>
        </Card>
      )}

      {/* 3-Column Analysis Grid matching FFigma.pdf Page 4 */}
      <CachedJdImagesCard applicationId={app._id} status={app.emailStatus} />
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* Card 1: Match score */}
        <Card className="p-6 flex flex-col">
          <h2 className="text-sm font-semibold text-foreground">Match score</h2>
          <div className="mt-3 flex items-baseline gap-1">
            <span className="text-6xl font-extrabold tracking-tight text-primary">
              {app.matchScore ?? '—'}
            </span>
            <span className="text-2xl font-bold text-foreground/80">/100</span>
          </div>

          <div className="mt-6 space-y-3 border-t border-border pt-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Skills</span>
              <span className="font-semibold text-foreground">
                {breakdown?.skills?.score ?? 0}/{breakdown?.skills?.max ?? 50}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Experience</span>
              <span className="font-semibold text-foreground">
                {breakdown?.experience?.score ?? 0}/{breakdown?.experience?.max ?? 30}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Education</span>
              <span className="font-semibold text-foreground">
                {breakdown?.education?.score ?? 0}/{breakdown?.education?.max ?? 20}
              </span>
            </div>
          </div>

          <p className="mt-auto pt-5 text-xs text-muted-foreground">
            A score does not guarantee selection.
          </p>
        </Card>

        {/* Card 2: Skills */}
        <Card className="p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Skills</h2>
            {(app.addedSkills?.length || 0) > 0 && (
              <span className="text-[11px] font-medium text-primary">
                +{app.addedSkills!.length} added
              </span>
            )}
          </div>

          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Matching</p>
            <div className="flex flex-wrap gap-1.5">
              {app.matchedSkills?.length ? (
                app.matchedSkills.map((s) => {
                  const isAdded = (app.addedSkills || []).some(
                    (a) => a.toLowerCase() === s.toLowerCase()
                  );
                  return (
                    <Badge
                      key={s}
                      variant="success"
                      className={isAdded ? 'gap-1 pr-1.5' : undefined}
                    >
                      <span>{s}</span>
                      {isAdded && (
                        <button
                          type="button"
                          disabled={updatingSkills}
                          onClick={() => handleUpdateSkills('remove', [s])}
                          className="rounded-full p-0.5 hover:bg-emerald-700/20"
                          title={`Undo added skill: ${s}`}
                          aria-label={`Remove ${s}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </Badge>
                  );
                })
              ) : (
                <span className="text-xs text-muted-foreground">None identified</span>
              )}
            </div>
          </div>

          <div>
            <p className="text-xs font-medium text-muted-foreground mb-2">Partial</p>
            <div className="flex flex-wrap gap-1.5">
              {app.partialSkills?.length ? (
                app.partialSkills.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={updatingSkills}
                    onClick={() => handleUpdateSkills('add', [s])}
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-200 disabled:opacity-60 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-900/60"
                    title={`Add "${s}" to matching skills`}
                  >
                    <span>{s}</span>
                    <Plus className="h-3 w-3" />
                  </button>
                ))
              ) : (
                <span className="text-xs text-muted-foreground">None</span>
              )}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Missing <span className="text-[11px] opacity-80">(click to add)</span>
              </p>
              {app.missingSkills && app.missingSkills.length > 1 && (
                <button
                  type="button"
                  disabled={updatingSkills}
                  onClick={() => handleUpdateSkills('add_all_missing')}
                  className="text-[11px] font-medium text-primary hover:underline disabled:opacity-50"
                >
                  + Add all
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {app.missingSkills?.length ? (
                app.missingSkills.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={updatingSkills}
                    onClick={() => handleUpdateSkills('add', [s])}
                    className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-200 disabled:opacity-60 dark:bg-red-950/60 dark:text-red-300 dark:hover:bg-red-900/60"
                    title={`Add missing skill "${s}"`}
                  >
                    <span>{s}</span>
                    <Plus className="h-3 w-3" />
                  </button>
                ))
              ) : (
                <span className="text-xs text-muted-foreground">None</span>
              )}
            </div>
          </div>

          {/* Add custom skill & optional save-to-resume toggle */}
          <div className="space-y-2 border-t border-border pt-3">
            <form onSubmit={handleAddCustomSkill} className="flex items-center gap-1.5">
              <Input
                value={customSkill}
                onChange={(e) => setCustomSkill(e.target.value)}
                placeholder="Add another skill..."
                className="h-8 text-xs"
                disabled={updatingSkills}
              />
              <Button
                type="submit"
                size="sm"
                variant="outline"
                className="h-8 px-2.5 text-xs shrink-0"
                disabled={updatingSkills || !customSkill.trim()}
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </Button>
            </form>
            <label className="flex cursor-pointer items-center gap-2 text-[11px] text-muted-foreground">
              <input
                type="checkbox"
                checked={saveToResume}
                onChange={(e) => setSaveToResume(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-input accent-primary"
              />
              <span>Also save added skills to my profile &amp; resume</span>
            </label>
          </div>

          <div className="border-t border-border pt-3">
            <p className="text-xs font-semibold text-foreground">Strengths</p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {app.candidateStrengths?.length
                ? app.candidateStrengths.join(' ')
                : 'Strength summary unavailable.'}
            </p>
          </div>
        </Card>

        {/* Card 3: Extracted details */}
        <Card className="p-6">
          <h2 className="text-sm font-semibold text-foreground">Extracted details</h2>
          <dl className="mt-4 divide-y divide-border text-sm">
            {[
              ['Location', job?.jobLocation || 'Unavailable'],
              ['Type', job?.employmentType || 'Unavailable'],
              ['Experience', job?.experienceRequirements || 'Unavailable'],
              ['Salary', job?.salary || 'Not available'],
              ['Recruiter', app.recruiterName || job?.hrName || 'Unavailable'],
              ['Email', app.recipientEmail || job?.hrEmail || 'Not provided'],
            ].map(([label, val]) => (
              <div key={label} className="grid grid-cols-3 gap-2 py-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="col-span-2 font-medium text-foreground break-words">{val}</dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      {/* Improvement suggestions (transparent coaching) */}
      {app.improvementSuggestions?.length > 0 && (
        <Card className="p-5">
          <h3 className="text-sm font-semibold text-foreground">Improvement suggestions</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {app.improvementSuggestions.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        </Card>
      )}

      {/* Action Buttons matching FFigma.pdf Page 4 */}
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button size="lg" variant="outline" onClick={openEditModal}>
          Edit details
        </Button>
        <Button size="lg" onClick={handleGenerateEmail} disabled={generating}>
          {generating ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              Generating email...
            </>
          ) : (
            'Generate email'
          )}
        </Button>
      </div>

      {/* Edit Details Modal */}
      <ConfirmDialog
        open={editOpen}
        title="Edit extracted details"
        description="Correct any field before generating your personalized email."
        confirmLabel="Save changes"
        onConfirm={handleSaveDetails}
        onCancel={() => setEditOpen(false)}
      >
        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Company</Label>
              <Input
                value={form.companyName}
                onChange={(e) => setForm({ ...form, companyName: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Job title</Label>
              <Input
                value={form.jobTitle}
                onChange={(e) => setForm({ ...form, jobTitle: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Recruiter name</Label>
              <Input
                value={form.recruiterName}
                onChange={(e) => setForm({ ...form, recruiterName: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Recruiter email</Label>
              <Input
                type="email"
                value={form.recipientEmail}
                onChange={(e) => setForm({ ...form, recipientEmail: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Location</Label>
              <Input
                value={form.jobLocation}
                onChange={(e) => setForm({ ...form, jobLocation: e.target.value })}
              />
            </div>
            <div>
              <Label className="text-xs">Employment type</Label>
              <Input
                value={form.employmentType}
                onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
              />
            </div>
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}
