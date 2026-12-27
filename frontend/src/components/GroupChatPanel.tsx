import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Send, Trash2, MessageSquare } from 'lucide-react';
import { groupsApi } from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/badge';
import { extractApiError, formatDateTime } from '@/utils';

export function GroupChatPanel({ groupId, groupName }: { groupId: string; groupName: string }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const prevCountRef = useRef(0);

  const { data, isLoading } = useQuery({
    queryKey: ['group-messages', groupId],
    queryFn: () => groupsApi.listMessages(groupId),
    enabled: Boolean(groupId),
    // Lightweight polling works seamlessly on Vercel serverless
    refetchInterval: 4000,
  });

  const messages = data?.messages || [];

  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      bottomRef.current?.scrollIntoView({ behavior: prevCountRef.current === 0 ? 'auto' : 'smooth' });
    }
    prevCountRef.current = messages.length;
  }, [messages.length]);

  useEffect(() => {
    prevCountRef.current = 0;
  }, [groupId]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = text.trim();
    if (!cleaned || sending) return;
    setSending(true);
    try {
      const res = await groupsApi.sendMessage(groupId, cleaned);
      setText('');
      queryClient.setQueryData(
        ['group-messages', groupId],
        (old: { messages: any[] } | undefined) => ({
          messages: [...(old?.messages || []), res.message],
        })
      );
    } catch (err) {
      toast.error(extractApiError(err, 'Could not send message.').message);
    } finally {
      setSending(false);
    }
  };

  const handleDelete = async (messageId: string) => {
    try {
      await groupsApi.deleteMessage(groupId, messageId);
      queryClient.setQueryData(
        ['group-messages', groupId],
        (old: { messages: any[] } | undefined) => ({
          messages: (old?.messages || []).filter((m) => m.id !== messageId),
        })
      );
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  return (
    <Card className="flex flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold text-foreground">{groupName} chat</h3>
        </div>
        <span className="text-[11px] text-muted-foreground">Text only · Members only</span>
      </div>

      {/* Messages area */}
      <div className="h-[380px] overflow-y-auto px-5 py-4 space-y-3 bg-background/40">
        {isLoading && <Skeleton className="h-24 w-full" />}

        {!isLoading && messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
            <MessageSquare className="h-8 w-8 opacity-50" />
            <p className="mt-2 text-sm font-medium text-foreground">No messages yet</p>
            <p className="mt-0.5 text-xs">
              Start chatting with your group about referrals, interviews, and openings.
            </p>
          </div>
        )}

        {messages.map((m) => (
          <div
            key={m.id}
            className={`group flex flex-col ${m.isMine ? 'items-end' : 'items-start'}`}
          >
            <div className="mb-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <span className="font-medium text-foreground/80">
                {m.isMine ? 'You' : m.senderName}
              </span>
              <span>· {formatDateTime(m.createdAt)}</span>
              {m.canDelete && (
                <button
                  type="button"
                  onClick={() => handleDelete(m.id)}
                  className="opacity-0 transition-opacity group-hover:opacity-100 text-muted-foreground hover:text-destructive"
                  aria-label="Delete message"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
            <div
              className={`max-w-[80%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed ${
                m.isMine
                  ? 'bg-primary text-primary-foreground rounded-tr-sm'
                  : 'border border-border bg-card text-foreground rounded-tl-sm'
              }`}
            >
              {m.text}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      {/* Text-only input */}
      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 border-t border-border bg-card px-4 py-3"
      >
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message..."
          maxLength={2000}
          className="flex-1"
          disabled={sending}
        />
        <Button type="submit" disabled={sending || !text.trim()}>
          <Send className="h-4 w-4" />
          Send
        </Button>
      </form>
    </Card>
  );
}
