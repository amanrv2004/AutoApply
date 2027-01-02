import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Search, Trash2, Eye, Pencil, RefreshCw } from 'lucide-react';
import { applicationApi } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/badge';
import { StatusBadge } from '@/components/StatusBadge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { extractApiError, formatShortDate } from '@/utils';
import {
  APPLIED_STATUSES,
  deleteCachedJdImagesForApplication,
} from '@/utils/jdImageCache';

const STATUS_OPTIONS = [
  'All',
  'Draft',
  'Ready to Send',
  'Sent',
  'Form Pending',
  'Applied via Form',
  'Failed',
  'Follow-up Required',
  'Response Received',
  'Interview Scheduled',
  'Rejected',
];

export function ApplicationsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('All');
  const [minScore, setMinScore] = useState('');
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['applications', search, status, minScore],
    queryFn: () =>
      applicationApi.list({
        search: search || undefined,
        status: status !== 'All' ? status : undefined,
        minScore: minScore || undefined,
      }),
  });

  const handleStatusChange = async (id: string, nextStatus: string) => {
    try {
      await applicationApi.updateStatus(id, { emailStatus: nextStatus });
      if (APPLIED_STATUSES.has(nextStatus)) {
        await deleteCachedJdImagesForApplication(id);
      }
      toast.success(`Marked as ${nextStatus}`);
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    try {
      await applicationApi.delete(deleteId);
      await deleteCachedJdImagesForApplication(deleteId);
      toast.success('Application deleted.');
      setDeleteId(null);
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const applications = data?.applications || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Applications</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Track every draft, sent application, response, and interview in one place.
          </p>
        </div>
        <Button onClick={() => navigate('/new-application')}>New application</Button>
      </div>

      {/* Filters */}
      <Card className="p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="relative sm:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              className="pl-9"
              placeholder="Search company, role, or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s === 'All' ? 'All statuses' : s}
              </option>
            ))}
          </select>
          <select
            value={minScore}
            onChange={(e) => setMinScore(e.target.value)}
            className="h-10 rounded-lg border border-input bg-card px-3 text-sm text-foreground"
          >
            <option value="">Any match score</option>
            <option value="80">80% and above</option>
            <option value="60">60% and above</option>
            <option value="40">40% and above</option>
          </select>
        </div>
      </Card>

      {/* Applications Table */}
      <Card className="overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                <th className="px-5 py-3">Company</th>
                <th className="px-4 py-3">Job title</th>
                <th className="px-4 py-3">Recruiter email</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Match</th>
                <th className="px-4 py-3">Resume</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading &&
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={8} className="px-5 py-4">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  </tr>
                ))}

              {!isLoading && applications.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-sm text-muted-foreground">
                    No applications match your current filters.
                  </td>
                </tr>
              )}

              {!isLoading &&
                applications.map((app) => (
                  <tr key={app._id} className="hover:bg-muted/40 transition-colors">
                    <td className="px-5 py-3.5 font-medium text-foreground">{app.companyName}</td>
                    <td className="px-4 py-3.5 text-foreground/90">{app.jobTitle}</td>
                    <td className="px-4 py-3.5 text-muted-foreground">
                      {app.recipientEmail || '—'}
                    </td>
                    <td className="px-4 py-3.5 text-muted-foreground whitespace-nowrap">
                      {formatShortDate(app.sentAt || app.createdAt)}
                    </td>
                    <td className="px-4 py-3.5 font-medium">
                      {app.matchScore !== null && app.matchScore !== undefined
                        ? `${app.matchScore}%`
                        : '—'}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-muted-foreground max-w-[140px] truncate">
                      {app.resumeName || '—'}
                    </td>
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={app.emailStatus} />
                        <select
                          aria-label="Update status"
                          value={app.emailStatus}
                          onChange={(e) => handleStatusChange(app._id, e.target.value)}
                          className="h-7 rounded border border-border bg-card px-1 text-[11px] text-muted-foreground"
                        >
                          {STATUS_OPTIONS.filter((s) => s !== 'All').map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          title="View application"
                          onClick={() => navigate(`/applications/${app._id}`)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {app.emailStatus !== 'Sent' ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            title={app.emailStatus === 'Failed' ? 'Retry email' : 'Edit draft'}
                            onClick={() => navigate(`/applications/${app._id}/preview`)}
                          >
                            {app.emailStatus === 'Failed' ? (
                              <RefreshCw className="h-4 w-4 text-primary" />
                            ) : (
                              <Pencil className="h-4 w-4" />
                            )}
                          </Button>
                        ) : null}
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Delete application"
                          onClick={() => setDeleteId(app._id)}
                        >
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>

      <ConfirmDialog
        open={Boolean(deleteId)}
        title="Delete application?"
        description="This permanently removes this application record from your tracking history."
        confirmLabel="Delete"
        destructive
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
