import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { dashboardApi } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/badge';
import { StatusBadge } from '@/components/StatusBadge';
import { SetupNotice } from '@/components/SetupNotice';
import { formatShortDate } from '@/utils';

export function DashboardPage() {
  const navigate = useNavigate();
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard-stats'],
    queryFn: dashboardApi.stats,
  });

  const statItems = [
    { label: 'Total', value: data?.stats.total ?? 0 },
    { label: 'Sent', value: data?.stats.sent ?? 0 },
    { label: 'Drafts', value: data?.stats.drafts ?? 0 },
    { label: 'Pending', value: data?.stats.pending ?? 0 },
    { label: 'Failed', value: data?.stats.failed ?? 0 },
    { label: 'Responses', value: data?.stats.responses ?? 0 },
  ];

  return (
    <div className="space-y-6">
      {/* Header matching FFigma.pdf Page 2 */}
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Overview</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {data?.gmail?.connected
            ? `Gmail connected: ${data.gmail.gmailAddress}.`
            : 'Gmail not connected.'}{' '}
          {data?.defaultResume
            ? `Default resume: ${data.defaultResume.originalFilename}`
            : 'No default resume uploaded yet.'}
        </p>
      </div>

      {/* Honest integration setup reminders if env keys are missing */}
      {data && (!data.integrations.geminiConfigured || !data.integrations.gmailConfigured) && (
        <SetupNotice
          title="Complete your environment setup to unlock live AI & Gmail sending"
          message="The app never simulates AI output or email delivery. Add the missing environment variables to your backend .env file and restart the server."
          envVars={[
            ...(!data.integrations.geminiConfigured ? ['GEMINI_API_KEY'] : []),
            ...(!data.integrations.gmailConfigured
              ? ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI']
              : []),
          ]}
          actionTo="/settings"
          actionLabel="View configuration status →"
        />
      )}

      {/* 6 Stat Cards matching FFigma.pdf Page 2 */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        {statItems.map((item) => (
          <Card key={item.label} className="p-5">
            <p className="text-xs font-medium text-muted-foreground">{item.label}</p>
            {isLoading ? (
              <Skeleton className="mt-2.5 h-8 w-12" />
            ) : (
              <p className="mt-1.5 text-3xl font-bold tracking-tight text-foreground">
                {item.value}
              </p>
            )}
          </Card>
        ))}
      </div>

      {/* Recent Applications Table matching FFigma.pdf Page 2 */}
      <Card className="overflow-hidden">
        <div className="px-6 py-5">
          <h2 className="text-base font-semibold text-foreground">Recent applications</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-border text-xs font-medium text-muted-foreground">
                <th className="px-6 py-3">Company</th>
                <th className="px-4 py-3">Job title</th>
                <th className="px-4 py-3">Recruiter email</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Match</th>
                <th className="px-6 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading &&
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td colSpan={6} className="px-6 py-4">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  </tr>
                ))}

              {!isLoading && (!data?.recentApplications || data.recentApplications.length === 0) && (
                <tr>
                  <td colSpan={6} className="px-6 py-12 text-center">
                    <p className="text-sm font-medium text-foreground">No applications yet</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Upload a job description and your resume to create your first tailored
                      application.
                    </p>
                    <Button
                      size="sm"
                      className="mt-4"
                      onClick={() => navigate('/new-application')}
                    >
                      Start your first application
                    </Button>
                  </td>
                </tr>
              )}

              {!isLoading &&
                data?.recentApplications.map((app) => (
                  <tr
                    key={app._id}
                    onClick={() =>
                      navigate(
                        app.emailStatus === 'Draft' || app.emailStatus === 'Ready to Send'
                          ? `/applications/${app._id}/preview`
                          : `/applications/${app._id}`
                      )
                    }
                    className="cursor-pointer transition-colors hover:bg-muted/50"
                  >
                    <td className="px-6 py-4 font-medium text-foreground">{app.companyName}</td>
                    <td className="px-4 py-4 text-foreground/90">{app.jobTitle}</td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {app.recipientEmail || '—'}
                    </td>
                    <td className="px-4 py-4 text-muted-foreground">
                      {formatShortDate(app.sentAt || app.createdAt)}
                    </td>
                    <td className="px-4 py-4 font-medium text-foreground">
                      {app.matchScore !== null && app.matchScore !== undefined
                        ? `${app.matchScore}%`
                        : '—'}
                    </td>
                    <td className="px-6 py-4">
                      <StatusBadge status={app.emailStatus} />
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </Card>

      {/* Quick Apply CTA matching FFigma.pdf Page 2 */}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" onClick={() => navigate('/new-application')}>
          Quick apply
        </Button>
        {!data?.gmail?.connected && (
          <Link to="/gmail">
            <Button size="lg" variant="outline">
              Connect Gmail
            </Button>
          </Link>
        )}
        {!data?.defaultResume && (
          <Link to="/resumes">
            <Button size="lg" variant="outline">
              Upload Resume
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}
