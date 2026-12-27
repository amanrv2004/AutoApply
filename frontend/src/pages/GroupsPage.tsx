import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  Users,
  Plus,
  UserPlus,
  Copy,
  Trash2,
  Share2,
  ExternalLink,
  Search,
  Send,
  X,
  LogIn,
  Loader2,
  CheckCircle2,
  MessageSquare,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { applicationApi, groupsApi, resumeApi } from '@/services/api';
import { GroupChatPanel } from '@/components/GroupChatPanel';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { Badge, Skeleton } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { extractApiError, formatShortDate, isValidEmailClient } from '@/utils';

export function GroupsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [groupTab, setGroupTab] = useState<'jobs' | 'chat'>('jobs');
  const [statusFilter, setStatusFilter] = useState<'all' | 'applied' | 'not_applied'>('all');
  const [search, setSearch] = useState('');

  // Create & Join group dialogs
  const [createOpen, setCreateOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [joinOpen, setJoinOpen] = useState(false);
  const [inviteCodeInput, setInviteCodeInput] = useState('');

  // Add friend input
  const [friendEmail, setFriendEmail] = useState('');
  const [addingFriend, setAddingFriend] = useState(false);

  // Share job modal
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTab, setShareTab] = useState<'from_app' | 'manual'>('from_app');
  const [selectedAppId, setSelectedAppId] = useState('');
  const [shareNotes, setShareNotes] = useState('');
  const [manualForm, setManualForm] = useState({
    companyName: '',
    jobTitle: '',
    recipientEmail: '',
    recruiterName: '',
    jobLocation: '',
    portalUrl: '',
    jobDescription: '',
    sharedStatus: 'not_applied' as 'applied' | 'not_applied',
  });
  const [sharing, setSharing] = useState(false);

  // Apply loading state
  const [applyingJobId, setApplyingJobId] = useState<string | null>(null);
  const [deleteGroupOpen, setDeleteGroupOpen] = useState(false);
  const [memberToRemove, setMemberToRemove] = useState<{ email: string; name: string } | null>(null);
  const [removingMember, setRemovingMember] = useState(false);
  const [showMembersPanel, setShowMembersPanel] = useState(true);

  const { data: groupsData, isLoading: loadingGroups } = useQuery({
    queryKey: ['groups'],
    queryFn: groupsApi.list,
  });

  const groups = groupsData?.groups || [];

  useEffect(() => {
    if (!selectedGroupId && groups.length > 0) {
      setSelectedGroupId(groups[0].id);
    } else if (selectedGroupId && groups.length > 0 && !groups.some((g) => g.id === selectedGroupId)) {
      setSelectedGroupId(groups[0].id);
    } else if (groups.length === 0) {
      setSelectedGroupId('');
    }
  }, [groups, selectedGroupId]);

  const { data: detailData, isLoading: loadingDetail, refetch: refetchDetail } = useQuery({
    queryKey: ['group-detail', selectedGroupId, statusFilter, search],
    queryFn: () =>
      groupsApi.detail(selectedGroupId, {
        status: statusFilter,
        search: search || undefined,
      }),
    enabled: Boolean(selectedGroupId),
  });

  const { data: myAppsData } = useQuery({
    queryKey: ['applications', 'share-picker'],
    queryFn: () => applicationApi.list({}),
    enabled: shareOpen && shareTab === 'from_app',
  });

  const { data: resumesData } = useQuery({
    queryKey: ['resumes'],
    queryFn: () => resumeApi.list(),
    staleTime: 30 * 60 * 1000,
  });

  const activeGroup = detailData?.group;
  const jobs = detailData?.jobs || [];
  const myApps = myAppsData?.applications || [];
  const defaultResume =
    resumesData?.resumes.find((r) => r.isDefault) || resumesData?.resumes[0] || null;

  const handleCreateGroup = async () => {
    if (groupName.trim().length < 2) {
      toast.error('Enter a group name (at least 2 characters).');
      return;
    }
    try {
      const res = await groupsApi.create({ name: groupName.trim(), description: groupDesc.trim() });
      toast.success(`Created group "${res.group.name}"!`);
      setCreateOpen(false);
      setGroupName('');
      setGroupDesc('');
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      setSelectedGroupId(res.group.id);
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleJoinGroup = async () => {
    if (!inviteCodeInput.trim()) {
      toast.error('Enter an invite code.');
      return;
    }
    try {
      const res = await groupsApi.join(inviteCodeInput.trim());
      toast.success(res.message);
      setJoinOpen(false);
      setInviteCodeInput('');
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      setSelectedGroupId(res.group.id);
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleAddFriend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroupId) return;
    const email = friendEmail.trim().toLowerCase();
    if (!isValidEmailClient(email)) {
      toast.error('Enter a valid email address.');
      return;
    }
    setAddingFriend(true);
    try {
      const res = await groupsApi.addMember(selectedGroupId, email);
      toast.success(res.message);
      setFriendEmail('');
      await refetchDetail();
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setAddingFriend(false);
    }
  };

  const handleRemoveMember = async () => {
    if (!selectedGroupId || !memberToRemove) return;
    setRemovingMember(true);
    try {
      const res = await groupsApi.removeMember(selectedGroupId, memberToRemove.email);
      toast.success(res.message);
      setMemberToRemove(null);
      await refetchDetail();
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setRemovingMember(false);
    }
  };

  const handleDeleteGroup = async () => {
    if (!selectedGroupId) return;
    try {
      await groupsApi.delete(selectedGroupId);
      toast.success('Group deleted.');
      setDeleteGroupOpen(false);
      setSelectedGroupId('');
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const handleShareJob = async () => {
    if (!selectedGroupId) return;
    setSharing(true);
    try {
      if (shareTab === 'from_app') {
        if (!selectedAppId) {
          toast.error('Select an application to share.');
          setSharing(false);
          return;
        }
        const res = await groupsApi.shareJob(selectedGroupId, {
          applicationId: selectedAppId,
          notes: shareNotes.trim(),
        });
        toast.success(res.message);
      } else {
        if (!manualForm.jobTitle.trim()) {
          toast.error('Enter the job role / title.');
          setSharing(false);
          return;
        }
        const res = await groupsApi.shareJob(selectedGroupId, {
          ...manualForm,
          notes: shareNotes.trim(),
        });
        toast.success(res.message);
      }
      setShareOpen(false);
      setSelectedAppId('');
      setShareNotes('');
      setManualForm({
        companyName: '',
        jobTitle: '',
        recipientEmail: '',
        recruiterName: '',
        jobLocation: '',
        portalUrl: '',
        jobDescription: '',
        sharedStatus: 'not_applied',
      });
      await refetchDetail();
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setSharing(false);
    }
  };

  const handleApplyToSharedJob = async (sharedJobId: string) => {
    if (!selectedGroupId) return;
    if (!defaultResume) {
      toast.error('Upload a resume in Resume Manager first.');
      navigate('/resumes');
      return;
    }
    setApplyingJobId(sharedJobId);
    try {
      const res = await groupsApi.applyToJob(selectedGroupId, sharedJobId, defaultResume.id);
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      navigate(res.nextRoute);
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setApplyingJobId(null);
    }
  };

  const handleDeleteSharedJob = async (sharedJobId: string) => {
    if (!selectedGroupId) return;
    try {
      await groupsApi.deleteJob(selectedGroupId, sharedJobId);
      toast.success('Removed shared job.');
      await refetchDetail();
      queryClient.invalidateQueries({ queryKey: ['groups'] });
    } catch (err) {
      toast.error(extractApiError(err).message);
    }
  };

  const copyInviteCode = (code: string) => {
    navigator.clipboard.writeText(code).then(
      () => toast.success(`Copied invite code: ${code}`),
      () => toast.info(`Invite code: ${code}`)
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">Groups</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Create a group with friends to share jobs you applied to — and ones you didn&apos;t —
            so everyone can apply with their own resume &amp; Gmail.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={() => setJoinOpen(true)}>
            <LogIn className="h-4 w-4" />
            Join with code
          </Button>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create group
          </Button>
        </div>
      </div>

      {loadingGroups && <Skeleton className="h-40 w-full" />}

      {!loadingGroups && groups.length === 0 && (
        <Card className="p-12 text-center">
          <Users className="mx-auto h-10 w-10 text-muted-foreground" />
          <h2 className="mt-3 text-base font-semibold text-foreground">No groups yet</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Create a group and add your friends by email or invite code to share job openings and
            HR emails together.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Button variant="outline" onClick={() => setJoinOpen(true)}>
              Join with code
            </Button>
            <Button onClick={() => setCreateOpen(true)}>Create your first group</Button>
          </div>
        </Card>
      )}

      {!loadingGroups && groups.length > 0 && (
        <div className="space-y-5">
          {/* Group selector chips */}
          <div className="flex flex-wrap gap-2">
            {groups.map((g) => (
              <button
                key={g.id}
                onClick={() => setSelectedGroupId(g.id)}
                className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-medium transition-colors ${
                  selectedGroupId === g.id
                    ? 'border-primary bg-secondary text-primary'
                    : 'border-border bg-card text-foreground hover:bg-muted'
                }`}
              >
                <Users className="h-4 w-4" />
                <span>{g.name}</span>
                <span className="rounded-full bg-background px-1.5 py-0.5 text-[11px] text-muted-foreground">
                  {g.jobCount}
                </span>
              </button>
            ))}
          </div>

          {loadingDetail && <Skeleton className="h-64 w-full" />}

          {activeGroup && (
            <>
              {/* Group Info & Members Card */}
              <Card className="p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="text-xl font-bold text-foreground">{activeGroup.name}</h2>
                    {activeGroup.description && (
                      <p className="mt-1 text-sm text-muted-foreground">{activeGroup.description}</p>
                    )}
                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      <button
                        onClick={() => copyInviteCode(activeGroup.inviteCode)}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2.5 py-1 font-mono font-medium text-foreground hover:bg-muted"
                        title="Copy invite code to share with friends"
                      >
                        Code: {activeGroup.inviteCode}
                        <Copy className="h-3 w-3 text-muted-foreground" />
                      </button>
                      <span>{activeGroup.memberCount} member(s)</span>
                      <span>·</span>
                      <span>{activeGroup.appliedCount} applied</span>
                      <span>·</span>
                      <span>{activeGroup.notAppliedCount} not applied</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setShowMembersPanel((prev) => !prev)}
                    >
                      <Users className="h-4 w-4" />
                      {showMembersPanel ? 'Hide members' : 'Members & invite'}
                      {showMembersPanel ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button onClick={() => setShareOpen(true)}>
                      <Share2 className="h-4 w-4" />
                      Share job
                    </Button>
                    {activeGroup.isOwner && (
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Delete group"
                        onClick={() => setDeleteGroupOpen(true)}
                      >
                        <Trash2 className="h-4 w-4 text-destructive" />
                      </Button>
                    )}
                  </div>
                </div>

                {/* Collapsible Add friend by email + member list */}
                {showMembersPanel && (
                <div className="border-t border-border pt-4 space-y-3">
                  <form onSubmit={handleAddFriend} className="flex flex-col gap-2 sm:flex-row sm:max-w-lg">
                    <Input
                      type="email"
                      placeholder="friend@gmail.com"
                      value={friendEmail}
                      onChange={(e) => setFriendEmail(e.target.value)}
                    />
                    <Button type="submit" variant="secondary" disabled={addingFriend}>
                      <UserPlus className="h-4 w-4" />
                      {addingFriend ? 'Adding...' : 'Add friend'}
                    </Button>
                  </form>

                  <div className="flex flex-wrap gap-2">
                    {activeGroup.members.map((m) => (
                      <span
                        key={m.email}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1 text-xs"
                      >
                        <span className="font-medium text-foreground">
                          {m.name || m.email}
                        </span>
                        {m.role === 'owner' && <Badge variant="indigo">Owner</Badge>}
                        {m.status === 'pending_signup' && (
                          <Badge variant="warning">Invited</Badge>
                        )}
                        {m.role !== 'owner' && activeGroup.isOwner && (
                          <button
                            type="button"
                            onClick={() =>
                              setMemberToRemove({ email: m.email, name: m.name || m.email })
                            }
                            className="text-muted-foreground hover:text-destructive"
                            title={`Remove ${m.name || m.email}`}
                            aria-label={`Remove ${m.email}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
                )}
              </Card>

              {/* Main View Toggle: Shared jobs | Group chat */}
              <div className="inline-flex rounded-lg border border-border bg-card p-1">
                <button
                  onClick={() => setGroupTab('jobs')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    groupTab === 'jobs'
                      ? 'bg-secondary text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Share2 className="h-3.5 w-3.5" />
                  Shared jobs ({activeGroup.jobCount})
                </button>
                <button
                  onClick={() => setGroupTab('chat')}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    groupTab === 'chat'
                      ? 'bg-secondary text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Group chat
                </button>
              </div>

              {groupTab === 'chat' ? (
                <GroupChatPanel groupId={activeGroup.id} groupName={activeGroup.name} />
              ) : (
                <>
              {/* Filters */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="inline-flex rounded-lg border border-border bg-card p-1">
                  {[
                    { id: 'all', label: `All (${activeGroup.jobCount})` },
                    { id: 'applied', label: `Applied (${activeGroup.appliedCount})` },
                    { id: 'not_applied', label: `Not applied (${activeGroup.notAppliedCount})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setStatusFilter(tab.id as any)}
                      className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                        statusFilter === tab.id
                          ? 'bg-secondary text-primary'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-72">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="pl-9"
                    placeholder="Search shared jobs..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>

              {/* Shared Jobs List */}
              {jobs.length === 0 ? (
                <Card className="p-10 text-center">
                  <Share2 className="mx-auto h-8 w-8 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium text-foreground">No shared jobs here yet</p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Share a job you already applied to — or a job you found and didn&apos;t apply
                    to — so your friends can send it too.
                  </p>
                  <Button size="sm" className="mt-4" onClick={() => setShareOpen(true)}>
                    Share a job
                  </Button>
                </Card>
              ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  {jobs.map((job) => (
                    <Card key={job.id} className="flex flex-col gap-3 p-5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-semibold text-foreground">{job.jobTitle}</h3>
                            <Badge
                              variant={job.sharedStatus === 'applied' ? 'success' : 'warning'}
                            >
                              {job.sharedStatus === 'applied' ? 'Applied' : 'Not applied'}
                            </Badge>
                          </div>
                          <p className="mt-0.5 text-sm text-muted-foreground">
                            {job.companyName !== 'Unavailable' ? job.companyName : 'Company not specified'}
                            {job.jobLocation ? ` · ${job.jobLocation}` : ''}
                          </p>
                        </div>
                        {job.canDelete && (
                          <button
                            onClick={() => handleDeleteSharedJob(job.id)}
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive"
                            aria-label="Remove shared job"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>

                      <div className="space-y-1 text-xs text-muted-foreground">
                        {job.recipientEmail && (
                          <p>
                            HR Email:{' '}
                            <span className="font-medium text-foreground">{job.recipientEmail}</span>
                            {job.recruiterName ? ` (${job.recruiterName})` : ''}
                          </p>
                        )}
                        {job.portalUrl && (
                          <p>
                            Portal:{' '}
                            <a
                              href={job.portalUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                            >
                              Open link <ExternalLink className="h-3 w-3" />
                            </a>
                          </p>
                        )}
                        <p>
                          Shared by <span className="font-medium text-foreground">{job.sharedByName}</span> ·{' '}
                          {formatShortDate(job.createdAt)}
                        </p>
                        {job.appliedBy.length > 0 && (
                          <p>
                            Applied by:{' '}
                            <span className="text-foreground">
                              {job.appliedBy.map((a) => a.name).filter(Boolean).join(', ')}
                            </span>
                          </p>
                        )}
                      </div>

                      {job.notes && (
                        <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-foreground/90">
                          {job.notes}
                        </p>
                      )}

                      <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-border pt-3">
                        {!job.hasCurrentUserApplied && job.recipientEmail ? (
                          <Button
                            size="sm"
                            disabled={applyingJobId === job.id}
                            onClick={() => handleApplyToSharedJob(job.id)}
                          >
                            {applyingJobId === job.id ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                Preparing...
                              </>
                            ) : (
                              <>
                                <Send className="h-3.5 w-3.5" />
                                Apply with my resume
                              </>
                            )}
                          </Button>
                        ) : job.hasCurrentUserApplied && job.myApplicationId ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate(`/applications/${job.myApplicationId}`)}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            View my application
                          </Button>
                        ) : null}
                        {!job.recipientEmail && job.portalUrl && !job.hasCurrentUserApplied && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={applyingJobId === job.id}
                            onClick={async () => {
                              if (!selectedGroupId) return;
                              setApplyingJobId(job.id);
                              try {
                                const res = await groupsApi.applyToJob(selectedGroupId, job.id);
                                window.open(job.portalUrl, '_blank', 'noopener,noreferrer');
                                toast.success(res.message);
                                queryClient.invalidateQueries({ queryKey: ['applications'] });
                                queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
                                navigate(res.nextRoute);
                              } catch (err) {
                                toast.error(extractApiError(err).message);
                              } finally {
                                setApplyingJobId(null);
                              }
                            }}
                          >
                            Open form &amp; track <ExternalLink className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    </Card>
                  ))}
                </div>
              )}
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* Create Group Dialog */}
      <ConfirmDialog
        open={createOpen}
        title="Create a job-sharing group"
        description="Invite friends by email or share the generated invite code."
        confirmLabel="Create group"
        onConfirm={handleCreateGroup}
        onCancel={() => setCreateOpen(false)}
      >
        <div className="space-y-3">
          <div>
            <Label className="text-xs">Group name</Label>
            <Input
              className="mt-1"
              placeholder="e.g. Placement Squad 2027"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
          </div>
          <div>
            <Label className="text-xs">Description (optional)</Label>
            <Input
              className="mt-1"
              placeholder="Full-stack & frontend openings"
              value={groupDesc}
              onChange={(e) => setGroupDesc(e.target.value)}
            />
          </div>
        </div>
      </ConfirmDialog>

      {/* Join Group Dialog */}
      <ConfirmDialog
        open={joinOpen}
        title="Join a group"
        description="Enter the invite code shared by your friend (e.g. AA-4F8A2C)."
        confirmLabel="Join group"
        onConfirm={handleJoinGroup}
        onCancel={() => setJoinOpen(false)}
      >
        <Input
          placeholder="AA-XXXXXX"
          value={inviteCodeInput}
          onChange={(e) => setInviteCodeInput(e.target.value.toUpperCase())}
          className="font-mono"
        />
      </ConfirmDialog>

      {/* Share Job Dialog */}
      <ConfirmDialog
        open={shareOpen}
        title={`Share job to ${activeGroup?.name || 'group'}`}
        description="Share a job you already applied to, or a job you found and didn't apply to yet."
        confirmLabel={sharing ? 'Sharing...' : 'Share job'}
        loading={sharing}
        onConfirm={handleShareJob}
        onCancel={() => setShareOpen(false)}
      >
        <div className="space-y-3 text-sm">
          <div className="inline-flex w-full rounded-lg border border-border bg-muted/40 p-1">
            <button
              type="button"
              onClick={() => setShareTab('from_app')}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                shareTab === 'from_app' ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'
              }`}
            >
              From my applications
            </button>
            <button
              type="button"
              onClick={() => setShareTab('manual')}
              className={`flex-1 rounded-md py-1.5 text-xs font-medium ${
                shareTab === 'manual' ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'
              }`}
            >
              New job (not applied / manual)
            </button>
          </div>

          {shareTab === 'from_app' ? (
            <div>
              <Label className="text-xs">Select application</Label>
              <select
                value={selectedAppId}
                onChange={(e) => setSelectedAppId(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-input bg-card px-2.5 text-xs"
              >
                <option value="">Choose an application...</option>
                {myApps.map((a) => (
                  <option key={a._id} value={a._id}>
                    {a.jobTitle} — {a.companyName} ({a.emailStatus})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <Label className="text-xs">Job role *</Label>
                  <Input
                    placeholder="React Developer"
                    value={manualForm.jobTitle}
                    onChange={(e) => setManualForm({ ...manualForm, jobTitle: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">Company</Label>
                  <Input
                    placeholder="Nimbus Labs"
                    value={manualForm.companyName}
                    onChange={(e) => setManualForm({ ...manualForm, companyName: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <Label className="text-xs">HR Email</Label>
                  <Input
                    type="email"
                    placeholder="hr@company.com"
                    value={manualForm.recipientEmail}
                    onChange={(e) => setManualForm({ ...manualForm, recipientEmail: e.target.value })}
                  />
                </div>
                <div>
                  <Label className="text-xs">Status</Label>
                  <select
                    value={manualForm.sharedStatus}
                    onChange={(e) =>
                      setManualForm({ ...manualForm, sharedStatus: e.target.value as any })
                    }
                    className="h-10 w-full rounded-lg border border-input bg-card px-2.5 text-xs"
                  >
                    <option value="not_applied">Not applied yet</option>
                    <option value="applied">Already applied</option>
                  </select>
                </div>
              </div>
              <Input
                placeholder="Portal URL (optional, if no HR email)"
                value={manualForm.portalUrl}
                onChange={(e) => setManualForm({ ...manualForm, portalUrl: e.target.value })}
              />
              <Textarea
                className="min-h-[70px] text-xs"
                placeholder="Job description snippet (optional — helps AI match resumes)"
                value={manualForm.jobDescription}
                onChange={(e) => setManualForm({ ...manualForm, jobDescription: e.target.value })}
              />
            </div>
          )}

          <div>
            <Label className="text-xs">Note for friends (optional)</Label>
            <Input
              className="mt-1"
              placeholder="e.g. Fast response, great for MERN devs!"
              value={shareNotes}
              onChange={(e) => setShareNotes(e.target.value)}
            />
          </div>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title={`Remove ${memberToRemove?.name || 'member'}?`}
        description={`Are you sure you want to remove ${memberToRemove?.email} from "${activeGroup?.name}"? They will lose access to shared jobs and group chat.`}
        confirmLabel={removingMember ? 'Removing...' : 'Remove member'}
        destructive
        loading={removingMember}
        onConfirm={handleRemoveMember}
        onCancel={() => setMemberToRemove(null)}
      />

      <ConfirmDialog
        open={deleteGroupOpen}
        title={`Delete "${activeGroup?.name}"?`}
        description="This deletes the group and all shared job posts inside it. Individual users' own applications stay safe."
        confirmLabel="Delete group"
        destructive
        onConfirm={handleDeleteGroup}
        onCancel={() => setDeleteGroupOpen(false)}
      />
    </div>
  );
}
