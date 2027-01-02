import axios from 'axios';
import type {
  ApplicationItem,
  DashboardStatsResponse,
  EmailTemplateItem,
  GmailInfo,
  GroupItem,
  GroupMessageItem,
  HrMessageItem,
  JobItem,
  RecruiterItem,
  ResumeItem,
  SharedJobItem,
  TrackedEmailItem,
  UserProfile,
} from '@/types';
import {
  deleteCachedResumeBlob,
  getCachedResumeBlob,
  getCachedResumeList,
  setCachedResumeBlob,
  setCachedResumeList,
} from '@/utils/resumeCache';

const TOKEN_KEY = 'autoapply_token';

function normalizeApiBaseUrl(raw?: string) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '/api';
  if (trimmed === '/api' || trimmed.endsWith('/api')) return trimmed;
  return `${trimmed}/api`;
}

export const api = axios.create({
  baseURL: normalizeApiBaseUrl(import.meta.env.VITE_API_URL),
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function saveToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export const authApi = {
  register: (payload: { name: string; email: string; password: string }) =>
    api.post<{ token: string; user: UserProfile }>('/auth/register', payload).then((r) => r.data),
  login: (payload: { email: string; password: string }) =>
    api.post<{ token: string; user: UserProfile }>('/auth/login', payload).then((r) => r.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
  me: () =>
    api
      .get<{
        user: UserProfile;
        gmail: GmailInfo;
        defaultResume: { _id: string; originalFilename: string; fileSize: number } | null;
        applicationCount: number;
      }>('/auth/me')
      .then((r) => r.data),
  updateProfile: (payload: Partial<UserProfile>) =>
    api.put<{ user: UserProfile }>('/auth/profile', payload).then((r) => r.data),
  forgotPassword: (email: string) =>
    api.post<{ success: boolean; message: string }>('/auth/forgot-password', { email }).then((r) => r.data),
  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    api.put<{ success: boolean; message: string }>('/auth/change-password', payload).then((r) => r.data),
};

export const configApi = {
  status: () =>
    api
      .get<{
        geminiConfigured: boolean;
        geminiModel: string;
        gmailConfigured: boolean;
        encryptionConfigured: boolean;
        maxFileSizeMb: number;
        maxFilesPerJob: number;
      }>('/config/status')
      .then((r) => r.data),
};

export const dashboardApi = {
  stats: () => api.get<DashboardStatsResponse>('/dashboard/stats').then((r) => r.data),
};

export const resumeApi = {
  /**
   * Serves cached resume list from browser IndexedDB when available
   * so MongoDB is not queried on every page navigation.
   * Pass { forceRefresh: true } to re-sync from MongoDB.
   */
  list: async (options?: { forceRefresh?: boolean }) => {
    if (!options?.forceRefresh) {
      const cached = await getCachedResumeList();
      if (cached && cached.length > 0) {
        return { resumes: cached };
      }
    }
    const data = await api.get<{ resumes: ResumeItem[] }>('/resume').then((r) => r.data);
    await setCachedResumeList(data.resumes);
    return data;
  },
  get: (id: string) => api.get<{ resume: ResumeItem }>(`/resume/${id}`).then((r) => r.data),
  upload: async (
    file: File,
    options?: { setDefault?: boolean; parseWithAI?: boolean; onProgress?: (pct: number) => void }
  ) => {
    const form = new FormData();
    form.append('resume', file);
    if (options?.setDefault) form.append('setDefault', 'true');
    if (options?.parseWithAI) form.append('parseWithAI', 'true');
    const data = await api
      .post<{ resume: ResumeItem; aiStatus: string; aiWarning: string | null }>(
        '/resume/upload',
        form,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress: (e) => {
            if (options?.onProgress && e.total) {
              options.onProgress(Math.round((e.loaded * 100) / e.total));
            }
          },
        }
      )
      .then((r) => r.data);

    // Save the uploaded resume file & updated metadata directly in browser IndexedDB
    await setCachedResumeBlob(data.resume.id, file);
    const existing = (await getCachedResumeList()) || [];
    const updatedList = data.resume.isDefault
      ? [data.resume, ...existing.map((r) => ({ ...r, isDefault: false }))]
      : [data.resume, ...existing];
    await setCachedResumeList(updatedList);
    return data;
  },
  setDefault: async (id: string) => {
    const data = await api
      .put<{ resume: ResumeItem }>(`/resume/${id}/default`)
      .then((r) => r.data);
    const existing = await getCachedResumeList();
    if (existing) {
      await setCachedResumeList(
        existing.map((r) => ({ ...r, isDefault: r.id === id }))
      );
    }
    return data;
  },
  delete: async (id: string) => {
    const data = await api.delete(`/resume/${id}`).then((r) => r.data);
    await deleteCachedResumeBlob(id);
    const existing = await getCachedResumeList();
    if (existing) {
      const remaining = existing.filter((r) => r.id !== id);
      await setCachedResumeList(remaining);
    }
    return data;
  },
  downloadBlob: async (id: string): Promise<Blob> => {
    const cachedBlob = await getCachedResumeBlob(id);
    if (cachedBlob) return cachedBlob;
    const blob = await api
      .get<Blob>(`/resume/${id}/download`, { responseType: 'blob' })
      .then((r) => r.data);
    await setCachedResumeBlob(id, blob);
    return blob;
  },
};

export const jobApi = {
  upload: (files: File[], rawText?: string, onProgress?: (pct: number) => void) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    if (rawText) form.append('rawText', rawText);
    return api
      .post<{ job: JobItem }>('/jobs/upload', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (e) => {
          if (onProgress && e.total) {
            onProgress(Math.round((e.loaded * 100) / e.total));
          }
        },
      })
      .then((r) => r.data);
  },
  analyze: (jobId: string) =>
    api
      .post<{
        job: JobItem;
        detectedEmails: string[];
        jdRecruiter?: {
          id: string;
          recruiterEmail: string;
          recruiterName: string;
          detectedEmails: Array<{ email: string; name?: string; confidence?: string }>;
        } | null;
        aiStatus: string;
        aiWarning: string | null;
        imageAnalysisMethod?: string;
      }>('/jobs/analyze', { jobId })
      .then((r) => r.data),
  get: (id: string) => api.get<{ job: JobItem }>(`/jobs/${id}`).then((r) => r.data),
  update: (id: string, payload: Partial<JobItem>) =>
    api.put<{ job: JobItem }>(`/jobs/${id}`, payload).then((r) => r.data),
};

export const recruiterApi = {
  extract: (files: File[]) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    return api
      .post<{
        recruiter: RecruiterItem;
        isUnclear: boolean;
        clarificationMessage: string;
        isPortalOnly: boolean;
        portalUrls: string[];
        aiStatus: string;
      }>('/recruiter/extract', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  validate: (payload: { email: string; recruiterName?: string; companyName?: string; designation?: string }) =>
    api
      .post<{ valid: boolean; email: string; recruiter?: RecruiterItem; message?: string }>(
        '/recruiter/validate',
        payload
      )
      .then((r) => r.data),
  update: (id: string, payload: Partial<RecruiterItem>) =>
    api.put<{ recruiter: RecruiterItem }>(`/recruiter/${id}`, payload).then((r) => r.data),
};

export const aiApi = {
  analyzeResume: async (resumeId: string) => {
    const data = await api
      .post<{ resume: ResumeItem; aiStatus: string; aiWarning: string | null }>('/ai/analyze-resume', {
        resumeId,
      })
      .then((r) => r.data);
    // Keep browser-cached resume profile in sync after AI parsing
    const existing = await getCachedResumeList();
    if (existing) {
      await setCachedResumeList(
        existing.map((r) =>
          r.id === resumeId
            ? {
                ...r,
                extractedProfile: data.resume.extractedProfile,
                isParsedByAI: data.resume.isParsedByAI,
              }
            : r
        )
      );
    }
    return data;
  },
  matchJob: (payload: {
    jobId: string;
    resumeId: string;
    recruiterId?: string | null;
    recipientEmail?: string;
    recruiterName?: string;
    applicationId?: string | null;
    allowDuplicate?: boolean;
    aiConsent?: boolean;
  }) =>
    api
      .post<{ application: ApplicationItem; analysis: any }>('/ai/match-job', payload)
      .then((r) => r.data),
  generateEmail: (payload: {
    applicationId: string;
    tone?: 'professional' | 'enthusiastic' | 'concise';
    templateId?: string | null;
    customInstructions?: string;
    greeting?: string;
  }) =>
    api
      .post<{ application: ApplicationItem; email: { subject: string; body: string; wordCount: number } }>(
        '/ai/generate-email',
        payload
      )
      .then((r) => r.data),
  regenerateEmail: (payload: {
    applicationId: string;
    tone?: 'professional' | 'enthusiastic' | 'concise';
    templateId?: string | null;
    customInstructions?: string;
    greeting?: string;
  }) =>
    api
      .post<{ application: ApplicationItem; email: { subject: string; body: string; wordCount: number } }>(
        '/ai/regenerate-email',
        payload
      )
      .then((r) => r.data),
  quickRoleApplication: (payload: {
    recipientEmail: string;
    jobTitle: string;
    resumeId: string;
    companyName?: string;
    recruiterName?: string;
    tone?: 'professional' | 'enthusiastic' | 'concise';
    aiConsent?: boolean;
  }) =>
    api
      .post<{ application: ApplicationItem; email: { subject: string; body: string; wordCount: number } }>(
        '/ai/quick-role-application',
        payload
      )
      .then((r) => r.data),
};

export const emailApi = {
  preview: (applicationId: string) =>
    api.get<{ preview: any }>(`/email/${applicationId}`).then((r) => r.data),
  saveDraft: (payload: Record<string, any>) =>
    api.post<{ application: ApplicationItem }>('/email/save-draft', payload).then((r) => r.data),
  send: (payload: {
    applicationId: string;
    recipientEmail: string;
    subject: string;
    body: string;
    resumeId?: string | null;
    attachResume: boolean;
    userApproved: true;
  }) =>
    api
      .post<{ success: boolean; application: ApplicationItem; delivery: { messageId: string; from: string } }>(
        '/email/send',
        payload
      )
      .then((r) => r.data),
};

export const gmailApi = {
  status: () =>
    api
      .get<{
        configured: boolean;
        requiredEnvVars: string[];
        redirectUri: string;
        requestedScopes: string[];
        connected: boolean;
        hasReadScope?: boolean;
        account: GmailInfo | null;
      }>('/gmail/status')
      .then((r) => r.data),
  connect: () => api.get<{ authUrl: string }>('/gmail/connect').then((r) => r.data),
  disconnect: () => api.delete<{ success: boolean; message: string }>('/gmail/disconnect').then((r) => r.data),
};

export const applicationApi = {
  summarizeFormJd: (jdText: string) =>
    api
      .post<{
        summary: {
          companyName: string;
          jobTitle: string;
          shortSummary: string;
          keySkills: string[];
          location: string;
          experience: string;
          salary: string;
          deadline: string;
          portalUrl: string;
          shortJdText: string;
        };
      }>('/applications/form/summarize', { jdText })
      .then((r) => r.data),
  summarizeFormImage: (files: File[], jdText?: string) => {
    const form = new FormData();
    files.forEach((f) => form.append('files', f));
    if (jdText) form.append('jdText', jdText);
    return api
      .post<{
        summary: {
          companyName: string;
          jobTitle: string;
          shortSummary: string;
          keySkills: string[];
          location: string;
          experience: string;
          salary: string;
          deadline: string;
          portalUrl: string;
          shortJdText: string;
        };
        imageAnalysisMethod?: string;
      }>('/applications/form/summarize-image', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      .then((r) => r.data);
  },
  updateSkills: async (
    id: string,
    payload: {
      action: 'add' | 'add_all_missing' | 'remove';
      skills?: string[];
      saveToResume?: boolean;
    }
  ) => {
    const data = await api
      .post<{
        application: ApplicationItem;
        updatedResume?: {
          id: string;
          extractedProfile: ResumeItem['extractedProfile'];
          isParsedByAI: boolean;
        } | null;
        updatedUserSkills?: string[] | null;
        savedToResume?: boolean;
      }>(`/applications/${id}/skills`, payload)
      .then((r) => r.data);
    if (data.updatedResume) {
      const existing = await getCachedResumeList();
      if (existing) {
        await setCachedResumeList(
          existing.map((r) =>
            r.id === data.updatedResume!.id
              ? {
                  ...r,
                  extractedProfile: data.updatedResume!.extractedProfile,
                  isParsedByAI: data.updatedResume!.isParsedByAI,
                }
              : r
          )
        );
      }
    }
    return data;
  },
  logForm: (payload: {
    portalUrl: string;
    jobTitle: string;
    companyName?: string;
    shortJd?: string;
    notes?: string;
    markApplied?: boolean;
    resumeId?: string | null;
    jobId?: string | null;
  }) =>
    api
      .post<{ application: ApplicationItem; message: string }>('/applications/form', payload)
      .then((r) => r.data),
  list: (params?: { search?: string; status?: string; minScore?: string; fromDate?: string; toDate?: string }) =>
    api
      .get<{ applications: ApplicationItem[]; pagination: { total: number; page: number; pages: number } }>(
        '/applications',
        { params }
      )
      .then((r) => r.data),
  get: (id: string) =>
    api
      .get<{
        application: ApplicationItem;
        job: JobItem | null;
        resume: ResumeItem | null;
        recruiter: RecruiterItem | null;
      }>(`/applications/${id}`)
      .then((r) => r.data),
  update: (id: string, payload: Record<string, any>) =>
    api.put<{ application: ApplicationItem }>(`/applications/${id}`, payload).then((r) => r.data),
  updateStatus: (id: string, payload: { emailStatus?: string; responseStatus?: string; notes?: string }) =>
    api.put<{ application: ApplicationItem }>(`/applications/${id}/status`, payload).then((r) => r.data),
  delete: (id: string) => api.delete(`/applications/${id}`).then((r) => r.data),
};

export const templateApi = {
  list: () => api.get<{ templates: EmailTemplateItem[] }>('/templates').then((r) => r.data),
  create: (payload: {
    name: string;
    subjectTemplate: string;
    bodyTemplate: string;
    tone?: 'professional' | 'enthusiastic' | 'concise';
    isDefault?: boolean;
  }) => api.post<{ template: EmailTemplateItem }>('/templates', payload).then((r) => r.data),
  update: (id: string, payload: Partial<EmailTemplateItem>) =>
    api.put<{ template: EmailTemplateItem }>(`/templates/${id}`, payload).then((r) => r.data),
  delete: (id: string) => api.delete(`/templates/${id}`).then((r) => r.data),
};

export const bulkApi = {
  queue: (payload: {
    resumeId?: string;
    items: Array<{ companyName: string; jobTitle: string; recipientEmail?: string; recruiterName?: string; jobDescription: string }>;
  }) => api.post<{ results: any[]; message: string }>('/bulk/queue', payload).then((r) => r.data),
};

export const inboxApi = {
  list: (params?: { email?: string; search?: string; applicationId?: string; unreadOnly?: boolean }) =>
    api
      .get<{
        messages: HrMessageItem[];
        unreadCount: number;
        gmailConnected: boolean;
        gmailAddress: string | null;
        hasReadScope: boolean;
        trackedEmails: TrackedEmailItem[];
        autoTrackedEmails: Array<{ email: string; companyName: string }>;
        lastSyncedAt: string | null;
      }>('/inbox', {
        params: {
          ...params,
          unreadOnly: params?.unreadOnly ? 'true' : undefined,
        },
      })
      .then((r) => r.data),
  sync: () =>
    api
      .post<{
        success: boolean;
        syncedCount: number;
        newMessages: number;
        watchedEmailsCount: number;
        updatedApplications: number;
        message: string;
      }>('/inbox/sync')
      .then((r) => r.data),
  markRead: (id: string, isRead = true) =>
    api.put<{ message: HrMessageItem }>(`/inbox/${id}/read`, { isRead }).then((r) => r.data),
  deleteMessage: (id: string) =>
    api.delete<{ success: boolean; message: string }>(`/inbox/${id}`).then((r) => r.data),
  addTrackedEmail: (payload: { email: string; label?: string }) =>
    api
      .post<{
        trackedEmails: TrackedEmailItem[];
        syncedMessages?: number;
        syncWarning?: string | null;
        message: string;
      }>('/inbox/tracked-emails', payload)
      .then((r) => r.data),
  removeTrackedEmail: (email: string) =>
    api
      .delete<{ trackedEmails: TrackedEmailItem[]; message: string }>(
        `/inbox/tracked-emails/${encodeURIComponent(email)}`
      )
      .then((r) => r.data),
};

export const groupsApi = {
  list: () => api.get<{ groups: GroupItem[] }>('/groups').then((r) => r.data),
  create: (payload: { name: string; description?: string }) =>
    api.post<{ group: GroupItem }>('/groups', payload).then((r) => r.data),
  join: (inviteCode: string) =>
    api.post<{ group: GroupItem; message: string }>('/groups/join', { inviteCode }).then((r) => r.data),
  detail: (groupId: string, params?: { status?: string; search?: string }) =>
    api.get<{ group: GroupItem; jobs: SharedJobItem[] }>(`/groups/${groupId}`, { params }).then((r) => r.data),
  delete: (groupId: string) => api.delete(`/groups/${groupId}`).then((r) => r.data),
  addMember: (groupId: string, email: string) =>
    api
      .post<{ group: GroupItem; friendRegistered: boolean; message: string }>(
        `/groups/${groupId}/members`,
        { email }
      )
      .then((r) => r.data),
  removeMember: (groupId: string, email: string) =>
    api
      .delete<{ group: GroupItem; message: string }>(
        `/groups/${groupId}/members/${encodeURIComponent(email)}`
      )
      .then((r) => r.data),
  shareJob: (
    groupId: string,
    payload: {
      applicationId?: string;
      companyName?: string;
      jobTitle?: string;
      recipientEmail?: string;
      recruiterName?: string;
      jobDescription?: string;
      jobLocation?: string;
      employmentType?: string;
      portalUrl?: string;
      notes?: string;
      sharedStatus?: 'applied' | 'not_applied';
    }
  ) =>
    api
      .post<{ sharedJob: any; message: string }>(`/groups/${groupId}/jobs`, payload)
      .then((r) => r.data),
  deleteJob: (groupId: string, sharedJobId: string) =>
    api.delete(`/groups/${groupId}/jobs/${sharedJobId}`).then((r) => r.data),
  applyToJob: (groupId: string, sharedJobId: string, resumeId?: string, markFormApplied?: boolean) =>
    api
      .post<{ application: ApplicationItem; nextRoute: string; portalUrl?: string; message: string }>(
        `/groups/${groupId}/jobs/${sharedJobId}/apply`,
        { resumeId, markFormApplied }
      )
      .then((r) => r.data),
  listMessages: (groupId: string) =>
    api
      .get<{ messages: GroupMessageItem[] }>(`/groups/${groupId}/messages`)
      .then((r) => r.data),
  sendMessage: (groupId: string, text: string) =>
    api
      .post<{ message: GroupMessageItem }>(`/groups/${groupId}/messages`, { text })
      .then((r) => r.data),
  deleteMessage: (groupId: string, messageId: string) =>
    api.delete(`/groups/${groupId}/messages/${messageId}`).then((r) => r.data),
};
