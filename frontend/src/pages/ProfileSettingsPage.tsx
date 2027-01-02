import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle, Plus, X, Sparkles, FileText, RefreshCw } from 'lucide-react';
import { aiApi, authApi, configApi, resumeApi } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input, Label, Textarea } from '@/components/ui/input';
import { extractApiError } from '@/utils';

function dedupeSkills(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    const clean = String(raw || '').trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);
  const [savingSkills, setSavingSkills] = useState(false);
  const [parsingResume, setParsingResume] = useState(false);
  const [newSkill, setNewSkill] = useState('');
  const [extraSkills, setExtraSkills] = useState<string[]>([]);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    linkedin: '',
    github: '',
    portfolio: '',
    profileSummary: '',
  });

  const { data: resumeData, refetch: refetchResumes } = useQuery({
    queryKey: ['resumes'],
    queryFn: () => resumeApi.list(),
    staleTime: 30 * 60 * 1000,
  });

  const resumes = resumeData?.resumes || [];
  const activeResume = useMemo(
    () => resumes.find((r) => r.isDefault) || resumes[0] || null,
    [resumes]
  );

  const resumeSkills = useMemo(() => {
    const profile = activeResume?.extractedProfile;
    if (!profile) return [];
    return dedupeSkills([
      ...(profile.technicalSkills || []),
      ...(profile.programmingLanguages || []),
      ...(profile.frameworks || []),
      ...(profile.databases || []),
      ...(profile.tools || []),
    ]);
  }, [activeResume]);

  const resumeSkillKeys = useMemo(
    () => new Set(resumeSkills.map((s) => s.toLowerCase())),
    [resumeSkills]
  );

  const combinedSkillCount = useMemo(
    () => dedupeSkills([...resumeSkills, ...extraSkills]).length,
    [resumeSkills, extraSkills]
  );

  useEffect(() => {
    if (user) {
      setForm({
        name: user.name || '',
        phone: user.phone || '',
        linkedin: user.linkedin || '',
        github: user.github || '',
        portfolio: user.portfolio || '',
        profileSummary: user.profileSummary || '',
      });
      setExtraSkills(Array.isArray(user.skills) ? user.skills : []);
    }
  }, [user]);

  const persistExtraSkills = async (nextSkills: string[], successMessage: string) => {
    setSavingSkills(true);
    try {
      const res = await authApi.updateProfile({ skills: nextSkills });
      setUser(res.user);
      setExtraSkills(Array.isArray(res.user.skills) ? res.user.skills : nextSkills);
      toast.success(successMessage);
    } catch (err) {
      toast.error(extractApiError(err, 'Could not update skills.').message);
    } finally {
      setSavingSkills(false);
    }
  };

  const handleAddSkills = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const parts = newSkill
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;

    const merged = dedupeSkills([...extraSkills, ...parts]);
    if (merged.length === extraSkills.length) {
      toast.info('Those skill(s) are already in your profile.');
      setNewSkill('');
      return;
    }
    setNewSkill('');
    await persistExtraSkills(
      merged,
      `Added ${parts.length === 1 ? `"${parts[0]}"` : `${parts.length} skills`} to your profile.`
    );
  };

  const handleRemoveSkill = async (skill: string) => {
    const next = extraSkills.filter((s) => s.toLowerCase() !== skill.toLowerCase());
    await persistExtraSkills(next, `Removed "${skill}" from your profile skills.`);
  };

  const handleParseResumeSkills = async () => {
    if (!activeResume) return;
    setParsingResume(true);
    try {
      const res = await aiApi.analyzeResume(activeResume.id);
      if (res.aiWarning) toast.warning(res.aiWarning);
      else toast.success('Resume skills extracted with AI!');
      await refetchResumes();
      queryClient.invalidateQueries({ queryKey: ['resumes'] });
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to parse resume.').message);
    } finally {
      setParsingResume(false);
    }
  };

  const handleRefreshResumes = async () => {
    try {
      const fresh = await resumeApi.list({ forceRefresh: true });
      queryClient.setQueryData(['resumes'], fresh);
      toast.success('Synced skills from your latest resume.');
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authApi.updateProfile(form);
      setUser(res.user);
      toast.success('Profile saved.');
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Profile</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          These details are reused automatically in your generated application email signatures.
        </p>
      </div>

      <Card className="p-6 max-w-2xl">
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Full name</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Email address</Label>
              <Input value={user?.email || ''} disabled />
            </div>
            <div className="space-y-1.5">
              <Label>Phone number</Label>
              <Input
                placeholder="+91 98765 43210"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>LinkedIn profile</Label>
              <Input
                placeholder="https://linkedin.com/in/..."
                value={form.linkedin}
                onChange={(e) => setForm({ ...form, linkedin: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>GitHub profile</Label>
              <Input
                placeholder="https://github.com/..."
                value={form.github}
                onChange={(e) => setForm({ ...form, github: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Portfolio website</Label>
              <Input
                placeholder="https://yourportfolio.dev"
                value={form.portfolio}
                onChange={(e) => setForm({ ...form, portfolio: e.target.value })}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Professional summary</Label>
            <Textarea
              placeholder="Brief overview of your background, focus areas, and key strengths..."
              value={form.profileSummary}
              onChange={(e) => setForm({ ...form, profileSummary: e.target.value })}
            />
          </div>

          <Button type="submit" disabled={saving}>
            {saving ? 'Saving...' : 'Save profile'}
          </Button>
        </form>
      </Card>

      {/* Skills Card: Resume Skills + Additional Profile Skills */}
      <Card className="p-6 max-w-2xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">Skills</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Skills from your resume combined with any extra skills you add here are used during
              AI job matching and email writing so your emails stay relevant to each job.
            </p>
          </div>
          <span className="rounded-full bg-secondary px-2.5 py-1 text-[11px] font-semibold text-primary">
            {combinedSkillCount} total
          </span>
        </div>

        {/* Resume skills */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <FileText className="h-3.5 w-3.5" />
              <span>
                From resume
                {activeResume ? ` (${activeResume.originalFilename})` : ''}
              </span>
            </div>
            {activeResume && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRefreshResumes}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                >
                  <RefreshCw className="h-3 w-3" />
                  Sync
                </button>
                <button
                  type="button"
                  disabled={parsingResume}
                  onClick={handleParseResumeSkills}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline disabled:opacity-50"
                >
                  <Sparkles className="h-3 w-3" />
                  {parsingResume ? 'Extracting...' : activeResume.isParsedByAI ? 'Re-extract' : 'Extract with AI'}
                </button>
              </div>
            )}
          </div>

          {!activeResume ? (
            <p className="text-xs text-muted-foreground">
              No resume uploaded yet.{' '}
              <Link to="/resumes" className="font-medium text-primary underline">
                Upload a resume
              </Link>{' '}
              to automatically show your resume skills here.
            </p>
          ) : resumeSkills.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {resumeSkills.map((skill) => (
                <Badge key={skill} variant="success">
                  {skill}
                </Badge>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-border bg-background/40 px-3.5 py-3 text-xs">
              <span className="text-muted-foreground">
                Resume skills have not been extracted yet.
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={parsingResume}
                onClick={handleParseResumeSkills}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {parsingResume ? 'Extracting...' : 'Extract from resume'}
              </Button>
            </div>
          )}
        </div>

        {/* Additional user-added profile skills */}
        <div className="space-y-2.5 border-t border-border pt-4">
          <p className="text-xs font-medium text-muted-foreground">
            Additional skills (used for matching &amp; tailored emails)
          </p>

          {extraSkills.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {extraSkills.map((skill) => {
                const alreadyInResume = resumeSkillKeys.has(skill.toLowerCase());
                return (
                  <Badge
                    key={skill}
                    variant={alreadyInResume ? 'muted' : 'indigo'}
                    className="gap-1 pr-1.5"
                  >
                    <span>{skill}</span>
                    <button
                      type="button"
                      disabled={savingSkills}
                      onClick={() => handleRemoveSkill(skill)}
                      className="rounded-full p-0.5 hover:bg-black/10 dark:hover:bg-white/10"
                      aria-label={`Remove ${skill}`}
                      title={`Remove ${skill}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Add any skills you know that aren&apos;t listed on your resume (comma-separated works
              too).
            </p>
          )}

          <form onSubmit={handleAddSkills} className="flex flex-wrap items-center gap-2 pt-1">
            <Input
              value={newSkill}
              onChange={(e) => setNewSkill(e.target.value)}
              placeholder="e.g. Docker, TypeScript, GraphQL, Redis"
              className="flex-1 min-w-[200px]"
              disabled={savingSkills}
            />
            <Button type="submit" disabled={savingSkills || !newSkill.trim()}>
              <Plus className="h-4 w-4" />
              {savingSkills ? 'Saving...' : 'Add skill'}
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
}

export function SettingsPage() {
  const { theme, setTheme } = useTheme();
  const { data: status } = useQuery({
    queryKey: ['config-status'],
    queryFn: configApi.status,
  });

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword });
      toast.success('Password updated.');
      setCurrentPassword('');
      setNewPassword('');
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setChangingPw(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Settings</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Manage appearance, security, and inspect live backend integration status.
        </p>
      </div>

      {/* Appearance */}
      <Card className="p-6 space-y-3">
        <h2 className="text-base font-semibold">Appearance</h2>
        <div className="flex gap-3">
          <Button
            variant={theme === 'light' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTheme('light')}
          >
            Light mode
          </Button>
          <Button
            variant={theme === 'dark' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setTheme('dark')}
          >
            Dark mode
          </Button>
        </div>
      </Card>

      {/* Integration Status */}
      <Card className="p-6 space-y-3">
        <h2 className="text-base font-semibold">Backend integration status</h2>
        <div className="space-y-2.5 text-sm">
          {[
            {
              label: `Google Gemini API (${status?.geminiModel || 'gemini-3.5-flash-lite'})`,
              ok: Boolean(status?.geminiConfigured),
            },
            {
              label: 'Gmail API OAuth 2.0',
              ok: Boolean(status?.gmailConfigured),
            },
            {
              label: 'AES-256-GCM Token Encryption Key',
              ok: Boolean(status?.encryptionConfigured),
            },
          ].map((item) => (
            <div key={item.label} className="flex items-center justify-between py-1">
              <span className="text-foreground">{item.label}</span>
              {item.ok ? (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-4 w-4" /> Configured
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                  <XCircle className="h-4 w-4" /> Missing env vars
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Change password */}
      <Card className="p-6 space-y-4">
        <h2 className="text-base font-semibold">Change password</h2>
        <form onSubmit={handlePasswordChange} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Current password</Label>
            <Input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>New password (min 8 characters)</Label>
            <Input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={changingPw}>
            {changingPw ? 'Updating...' : 'Update password'}
          </Button>
        </form>
      </Card>
    </div>
  );
}
