import { Badge } from '@/components/ui/badge';
import type { EmailStatus } from '@/types';

const STATUS_MAP: Record<
  string,
  { variant: 'success' | 'warning' | 'destructive' | 'indigo' | 'muted' | 'default'; label: string }
> = {
  Sent: { variant: 'success', label: 'Sent' },
  'Applied via Form': { variant: 'success', label: 'Applied via form' },
  'Form Pending': { variant: 'warning', label: 'Form pending' },
  'Interview Scheduled': { variant: 'indigo', label: 'Interview scheduled' },
  'Response Received': { variant: 'indigo', label: 'Response received' },
  Draft: { variant: 'warning', label: 'Draft' },
  'Ready to Send': { variant: 'default', label: 'Ready to send' },
  Sending: { variant: 'default', label: 'Sending...' },
  Failed: { variant: 'destructive', label: 'Failed' },
  Rejected: { variant: 'muted', label: 'Rejected' },
  'Follow-up Required': { variant: 'warning', label: 'Follow-up required' },
};

export function StatusBadge({ status }: { status: EmailStatus | string }) {
  const cfg = STATUS_MAP[status] || { variant: 'muted' as const, label: status };
  return <Badge variant={cfg.variant}>{cfg.label}</Badge>;
}
