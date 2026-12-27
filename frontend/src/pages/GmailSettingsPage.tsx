import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckCircle2, Mail, ShieldCheck, Unplug } from 'lucide-react';
import { gmailApi } from '@/services/api';
import { useAuth } from '@/context/AuthContext';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { SetupNotice } from '@/components/SetupNotice';
import { extractApiError, formatDateTime } from '@/utils';

export function GmailSettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { refreshUser } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['gmail-status'],
    queryFn: gmailApi.status,
  });

  useEffect(() => {
    const connected = searchParams.get('connected');
    const error = searchParams.get('error');
    if (connected === 'true') {
      toast.success('Gmail connected successfully!');
      queryClient.invalidateQueries({ queryKey: ['gmail-status'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      refreshUser();
      setSearchParams({});
    } else if (error) {
      toast.error(`Gmail connection error: ${error}`);
      setSearchParams({});
    }
  }, [searchParams, setSearchParams, queryClient, refreshUser]);

  const handleConnect = async () => {
    try {
      const { authUrl } = await gmailApi.connect();
      window.location.href = authUrl;
    } catch (err) {
      toast.error(extractApiError(err, 'Could not initiate Gmail OAuth.').message);
    }
  };

  const handleDisconnect = async () => {
    try {
      await gmailApi.disconnect();
      toast.success('Gmail disconnected.');
      queryClient.invalidateQueries({ queryKey: ['gmail-status'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      refreshUser();
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">Gmail Integration</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Send approved application emails directly from your own Gmail account using Google OAuth
          2.0.
        </p>
      </div>

      {data && !data.configured && (
        <SetupNotice
          title="Google OAuth 2.0 credentials not configured"
          message={`To connect a real Gmail account, create a Web Application OAuth client in Google Cloud Console with Authorized redirect URI: ${data.redirectUri}, enable the Gmail API, and set these variables in backend/.env.`}
          envVars={data.requiredEnvVars}
        />
      )}

      <Card className="p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-secondary text-primary">
              <Mail className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-semibold text-foreground">Google Gmail Account</h2>
                {data?.connected ? (
                  <Badge variant="success">Connected</Badge>
                ) : (
                  <Badge variant="muted">Not connected</Badge>
                )}
              </div>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {data?.connected
                  ? `${data.account?.gmailAddress} · Connected ${formatDateTime(data.account?.connectedAt)}`
                  : 'Connect your account to send approved job applications.'}
              </p>
            </div>
          </div>

          {data?.connected ? (
            <div className="flex flex-wrap items-center gap-2">
              {!data.hasReadScope && (
                <Button onClick={handleConnect}>Grant reply-read access</Button>
              )}
              <Button variant="outline" onClick={handleDisconnect}>
                <Unplug className="h-4 w-4" />
                Disconnect Gmail
              </Button>
            </div>
          ) : (
            <Button onClick={handleConnect} disabled={isLoading || !data?.configured}>
              Connect Gmail
            </Button>
          )}
        </div>

        <div className="border-t border-border pt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs text-muted-foreground">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <div>
              <p className="font-medium text-foreground">Minimum necessary scopes</p>
              <p className="mt-1">
                We request <code>gmail.send</code>, <code>gmail.readonly</code> (filtered strictly to
                your tracked HR emails and sent application threads), and your email address. We
                never ask for your Gmail password.
              </p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <p className="font-medium text-foreground">Encrypted OAuth tokens</p>
              <p className="mt-1">
                Access and refresh tokens are encrypted using AES-256-GCM before storage in
                MongoDB. You can disconnect and revoke access anytime.
              </p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
}
