import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileText, Upload, Star, Trash2, Download, Sparkles, RefreshCw } from 'lucide-react';
import { aiApi, resumeApi } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge, Skeleton } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { extractApiError, formatBytes, formatShortDate } from '@/utils';

export function ResumesPage() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [parsingId, setParsingId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['resumes'],
    queryFn: () => resumeApi.list(),
    staleTime: 30 * 60 * 1000,
  });

  const handleRefreshFromDB = async () => {
    setSyncing(true);
    try {
      const fresh = await resumeApi.list({ forceRefresh: true });
      queryClient.setQueryData(['resumes'], fresh);
      toast.success('Resumes synced from database.');
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSyncing(false);
    }
  };

  const resumes = data?.resumes || [];

  const handleUpload = async (file?: File) => {
    if (!file) return;
    setUploading(true);
    try {
      await resumeApi.upload(file);
      toast.success(`Uploaded ${file.name}`);
      queryClient.invalidateQueries({ queryKey: ['resumes'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setUploading(false);
    }
  };

  const handleSetDefault = async (id: string) => {
    try {
      await resumeApi.setDefault(id);
      toast.success('Default resume updated.');
      queryClient.invalidateQueries({ queryKey: ['resumes'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleParseAI = async (id: string) => {
    setParsingId(id);
    try {
      const res = await aiApi.analyzeResume(id);
      if (res.aiWarning) toast.warning(res.aiWarning);
      else toast.success('Resume parsed with AI!');
      queryClient.invalidateQueries({ queryKey: ['resumes'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setParsingId(null);
    }
  };

  const handleDownload = async (id: string, filename: string) => {
    try {
      const blob = await resumeApi.downloadBlob(id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await resumeApi.delete(deleteId);
      toast.success('Resume deleted.');
      setDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ['resumes'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Resume Manager</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Saved in MongoDB and cached in your browser so they load instantly without repeated DB
            reads.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={handleRefreshFromDB} disabled={syncing}>
            <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
            Sync
          </Button>
          <Button onClick={() => inputRef.current?.click()} disabled={uploading}>
            <Upload className="h-4 w-4" />
            {uploading ? 'Uploading...' : 'Upload resume'}
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.docx"
            className="hidden"
            onChange={(e) => {
              handleUpload(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {isLoading && <Skeleton className="h-48 w-full" />}

      {!isLoading && resumes.length === 0 && (
        <Card className="p-12 text-center">
          <FileText className="mx-auto h-10 w-10 text-muted-foreground" />
          <p className="mt-3 font-medium text-foreground">No resumes uploaded yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload your PDF or DOCX resume to start matching against job descriptions.
          </p>
          <Button className="mt-5" onClick={() => inputRef.current?.click()}>
            Upload your first resume
          </Button>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {resumes.map((r) => (
          <Card key={r.id} className="p-5 flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-primary">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-semibold text-foreground">{r.originalFilename}</p>
                    {r.isDefault && <Badge variant="indigo">Default</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {formatBytes(r.fileSize)} · Uploaded {formatShortDate(r.createdAt)} ·{' '}
                    {r.isParsedByAI ? 'AI parsed' : 'Text extracted'}
                  </p>
                </div>
              </div>
            </div>

            {r.extractedProfile?.technicalSkills && r.extractedProfile.technicalSkills.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {r.extractedProfile.technicalSkills.slice(0, 8).map((skill) => (
                  <Badge key={skill} variant="muted">
                    {skill}
                  </Badge>
                ))}
              </div>
            )}

            <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3">
              {!r.isDefault && (
                <Button size="sm" variant="outline" onClick={() => handleSetDefault(r.id)}>
                  <Star className="h-3.5 w-3.5" />
                  Set default
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleParseAI(r.id)}
                disabled={parsingId === r.id}
              >
                <Sparkles className="h-3.5 w-3.5" />
                {parsingId === r.id ? 'Parsing...' : 'Parse with AI'}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleDownload(r.id, r.originalFilename)}
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="ml-auto text-destructive hover:text-destructive"
                onClick={() => setDeleteId(r.id)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          </Card>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete resume?"
        description="The original uploaded resume file will be permanently removed from storage."
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
