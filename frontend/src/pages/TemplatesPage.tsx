import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Plus, Trash2 } from 'lucide-react';
import { templateApi } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { extractApiError } from '@/utils';

export function TemplatesPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [tone, setTone] = useState<'professional' | 'enthusiastic' | 'concise'>('professional');
  const [subjectTemplate, setSubjectTemplate] = useState('Application for [Job Title] – [Candidate Name]');
  const [bodyTemplate, setBodyTemplate] = useState('');

  const { data } = useQuery({ queryKey: ['templates'], queryFn: templateApi.list });
  const templates = data?.templates || [];

  const handleCreate = async () => {
    try {
      await templateApi.create({ name, tone, subjectTemplate, bodyTemplate });
      toast.success('Template saved.');
      setOpen(false);
      setName('');
      setBodyTemplate('');
      queryClient.invalidateQueries({ queryKey: ['templates'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await templateApi.delete(id);
      toast.success('Template removed.');
      queryClient.invalidateQueries({ queryKey: ['templates'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Email Templates</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Guide the AI&apos;s structure and tone while keeping every application genuinely personalized.
          </p>
        </div>
        <Button onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          New template
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {templates.map((t) => (
          <Card key={t._id} className="p-5 flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-foreground">{t.name}</h3>
                  {t.isDefault && <Badge variant="indigo">Default</Badge>}
                  <Badge variant="muted">{t.tone}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">Subject: {t.subjectTemplate}</p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => handleDelete(t._id)}>
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
            <pre className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 font-sans text-xs leading-relaxed text-foreground/90 max-h-48 overflow-y-auto">
              {t.bodyTemplate}
            </pre>
          </Card>
        ))}
      </div>

      <ConfirmDialog
        open={open}
        title="Create email template"
        description="Use placeholders like [Job Title], [Company Name], [Recruiter Name / Hiring Team], and [Candidate Name]."
        confirmLabel="Save template"
        onConfirm={handleCreate}
        onCancel={() => setOpen(false)}
      >
        <div className="space-y-3 text-sm">
          <div>
            <Label className="text-xs">Template name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Internship Follow-up" />
          </div>
          <div>
            <Label className="text-xs">Tone</Label>
            <select
              value={tone}
              onChange={(e) => setTone(e.target.value as any)}
              className="mt-1 h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm"
            >
              <option value="professional">Professional</option>
              <option value="enthusiastic">Enthusiastic</option>
              <option value="concise">Concise</option>
            </select>
          </div>
          <div>
            <Label className="text-xs">Subject template</Label>
            <Input value={subjectTemplate} onChange={(e) => setSubjectTemplate(e.target.value)} />
          </div>
          <div>
            <Label className="text-xs">Body template</Label>
            <Textarea
              className="min-h-[140px]"
              value={bodyTemplate}
              onChange={(e) => setBodyTemplate(e.target.value)}
              placeholder="Dear [Recruiter Name / Hiring Team],..."
            />
          </div>
        </div>
      </ConfirmDialog>
    </div>
  );
}
