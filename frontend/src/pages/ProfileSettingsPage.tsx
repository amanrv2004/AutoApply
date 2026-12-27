import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react';
import { authApi, configApi } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { extractApiError } from '@/utils';
import { HrRepliesSection } from '@/components/HrRepliesSection';

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    linkedin: '',
    github: '',
    portfolio: '',
    profileSummary: '',
  });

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
    }
  }, [user]);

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

      {/* Tracked HR Email IDs & Incoming Emails on Profile */}
      <HrRepliesSection
        title="Tracked HR emails & received messages"
        description="Add HR/recruiter email IDs below. Whenever they send you an email, it will appear right here on your profile."
        compact
      />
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
