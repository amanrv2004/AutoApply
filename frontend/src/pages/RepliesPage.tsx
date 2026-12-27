import { HrRepliesSection } from '@/components/HrRepliesSection';

export function RepliesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-foreground">HR Replies</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          All incoming emails from recruiters you track and from applications you&apos;ve sent.
        </p>
      </div>

      <HrRepliesSection
        title="Inbox from tracked HR emails"
        description="Emails are synced strictly from addresses you add here and recipients of your sent applications — never your unrelated personal emails."
      />
    </div>
  );
}
