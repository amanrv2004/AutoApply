import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileText, Image as ImageIcon, X, Loader2, Layers, Sparkles, ExternalLink, CheckCircle2 } from 'lucide-react';
import {
  aiApi,
  applicationApi,
  bulkApi,
  configApi,
  jobApi,
  recruiterApi,
  resumeApi,
} from '@/services/api';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import { SetupNotice } from '@/components/SetupNotice';
import { extractApiError, formatBytes, isValidEmailClient } from '@/utils';
import {
  clearDraftJdImages,
  getDraftJdImages,
  isImageFile,
  moveDraftJdImagesToApplication,
  saveDraftJdImages,
} from '@/utils/jdImageCache';

const JD_ACCEPT = '.pdf,.doc,.docx,.txt,.png,.jpg,.jpeg,.webp';
const IMAGE_ACCEPT = '.png,.jpg,.jpeg,.webp';
const RESUME_ACCEPT = '.pdf,.docx';

function FilePreviewItem({
  file,
  onRemove,
}: {
  file: File;
  onRemove: () => void;
}) {
  const isImg = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isImg) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file, isImg]);

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-border bg-background/60 px-2.5 py-2 text-xs">
      <div className="flex min-w-0 items-center gap-2.5">
        {isImg && previewUrl ? (
          <img
            src={previewUrl}
            alt={file.name}
            className="h-9 w-9 shrink-0 rounded-md border border-border object-cover"
          />
        ) : isImg ? (
          <ImageIcon className="h-4 w-4 shrink-0 text-primary" />
        ) : (
          <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
        )}
        <div className="min-w-0">
          <p className="truncate font-medium text-foreground">{file.name}</p>
          <p className="text-[11px] text-muted-foreground">
            {formatBytes(file.size)}
            {isImg ? ' · Saved in browser · AI Vision ready' : ''}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="shrink-0 p-1 text-muted-foreground hover:text-destructive"
        aria-label="Remove file"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function NewApplicationPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<'single' | 'form' | 'bulk'>('single');
  const [formUrl, setFormUrl] = useState('');
  const [formRole, setFormRole] = useState('');
  const [formCompany, setFormCompany] = useState('');
  const [formRawJd, setFormRawJd] = useState('');
  const [formImages, setFormImages] = useState<File[]>([]);
  const [formImgDragActive, setFormImgDragActive] = useState(false);
  const [formShortJd, setFormShortJd] = useState('');
  const [formKeySkills, setFormKeySkills] = useState<string[]>([]);
  const [extractingShortJd, setExtractingShortJd] = useState(false);
  const [formNotes, setFormNotes] = useState('');
  const [savingForm, setSavingForm] = useState(false);
  const [jdFiles, setJdFiles] = useState<File[]>([]);
  const [jdRawText, setJdRawText] = useState('');
  const [jdDragActive, setJdDragActive] = useState(false);

  const [recruiterEmail, setRecruiterEmail] = useState('');
  const [jobRole, setJobRole] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [recruiterName, setRecruiterName] = useState('');

  const [selectedResumeId, setSelectedResumeId] = useState<string>('');
  const [resumeDragActive, setResumeDragActive] = useState(false);
  const [uploadingResume, setUploadingResume] = useState(false);

  const [aiConsent, setAiConsent] = useState(false);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [processingStep, setProcessingStep] = useState<string | null>(null);
  const [progress, setProgress] = useState<number>(0);

  // Bulk queue state
  const [bulkText, setBulkText] = useState('');
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  const jdInputRef = useRef<HTMLInputElement>(null);
  const formImgInputRef = useRef<HTMLInputElement>(null);
  const resumeInputRef = useRef<HTMLInputElement>(null);
  const draftsHydratedRef = useRef(false);

  // Restore any draft JD images previously saved in browser IndexedDB
  useEffect(() => {
    let active = true;
    Promise.all([getDraftJdImages('single'), getDraftJdImages('form')]).then(
      ([singleImgs, formImgs]) => {
        if (!active) return;
        if (singleImgs.length > 0) setJdFiles((prev) => (prev.length === 0 ? singleImgs : prev));
        if (formImgs.length > 0) setFormImages((prev) => (prev.length === 0 ? formImgs : prev));
        draftsHydratedRef.current = true;
      }
    );
    return () => {
      active = false;
    };
  }, []);

  // Persist JD image changes directly in browser IndexedDB
  useEffect(() => {
    if (!draftsHydratedRef.current) return;
    saveDraftJdImages('single', jdFiles.filter(isImageFile)).catch(() => {});
  }, [jdFiles]);

  useEffect(() => {
    if (!draftsHydratedRef.current) return;
    saveDraftJdImages('form', formImages.filter(isImageFile)).catch(() => {});
  }, [formImages]);

  const { data: resumeData, refetch: refetchResumes } = useQuery({
    queryKey: ['resumes'],
    queryFn: () => resumeApi.list(),
    staleTime: 30 * 60 * 1000,
  });

  const { data: configStatus } = useQuery({
    queryKey: ['config-status'],
    queryFn: configApi.status,
  });

  const resumes = resumeData?.resumes || [];

  useEffect(() => {
    if (!selectedResumeId && resumes.length > 0) {
      const def = resumes.find((r) => r.isDefault) || resumes[0];
      setSelectedResumeId(def.id);
    }
  }, [resumes, selectedResumeId]);

  // Support pasting screenshots directly from clipboard on both Email/JD and Form tabs!
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (mode !== 'single' && mode !== 'form') return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedImages: File[] = [];
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            const rawExt = (file.type.split('/')[1] || 'png').toLowerCase();
            const ext = rawExt === 'jpeg' ? 'jpg' : ['png', 'jpg', 'webp'].includes(rawExt) ? rawExt : 'png';
            const mime = ext === 'jpg' ? 'image/jpeg' : `image/${ext}`;
            const named = new File(
              [file],
              `pasted-screenshot-${Date.now()}-${pastedImages.length}.${ext}`,
              { type: mime }
            );
            pastedImages.push(named);
          }
        }
      }
      if (pastedImages.length > 0) {
        if (mode === 'form') {
          setFormImages((prev) => [...prev, ...pastedImages]);
          toast.success(`Pasted ${pastedImages.length} screenshot(s) for AI image analysis.`);
        } else {
          setJdFiles((prev) => [...prev, ...pastedImages]);
          toast.success(`Pasted ${pastedImages.length} screenshot(s) into Job Description.`);
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [mode]);

  const handleResumeUpload = async (file?: File) => {
    if (!file) return;
    setUploadingResume(true);
    try {
      const res = await resumeApi.upload(file, { setDefault: resumes.length === 0 });
      await refetchResumes();
      setSelectedResumeId(res.resume.id);
      toast.success(`Uploaded ${res.resume.originalFilename}`);
    } catch (err) {
      toast.error(extractApiError(err, 'Resume upload failed.').message);
    } finally {
      setUploadingResume(false);
    }
  };

  const handleQuickRoleGenerate = async () => {
    const email = recruiterEmail.trim();
    const role = jobRole.trim();

    if (!email || !isValidEmailClient(email)) {
      toast.error('Please enter a valid HR email address.');
      return;
    }
    if (!role) {
      toast.error('Please enter the job role (e.g., React Developer).');
      return;
    }
    if (!selectedResumeId) {
      toast.error('Please upload or select a resume first.');
      return;
    }
    if (!aiConsent) {
      toast.error('Please confirm consent to send files to Google Gemini for analysis.');
      return;
    }

    try {
      setProgress(45);
      setProcessingStep(`Generating application email for ${role}...`);
      const res = await aiApi.quickRoleApplication({
        recipientEmail: email,
        jobTitle: role,
        resumeId: selectedResumeId,
        companyName: companyName.trim() || undefined,
        recruiterName: recruiterName.trim() || undefined,
        aiConsent: true,
      });
      setProgress(100);
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      toast.success('Role-based email generated! Review and approve to send.');
      navigate(`/applications/${res.application._id}/preview`);
    } catch (err) {
      toast.error(extractApiError(err, 'Failed to generate email.').message);
    } finally {
      setProcessingStep(null);
      setProgress(0);
    }
  };

  const handleAnalyze = async () => {
    const hasJd = jdFiles.length > 0 || Boolean(jdRawText.trim());

    // If user only entered HR email + job role (no JD), generate the role-based email and open Preview
    if (!hasJd && recruiterEmail.trim() && jobRole.trim()) {
      await handleQuickRoleGenerate();
      return;
    }

    if (!hasJd) {
      toast.error('Upload a JD file/screenshot, or enter HR email + Job role in Recruiter.');
      return;
    }
    if (!selectedResumeId) {
      toast.error('Please upload or select a resume first.');
      return;
    }
    if (recruiterEmail.trim() && !isValidEmailClient(recruiterEmail.trim())) {
      toast.error('The recruiter email address does not look valid.');
      return;
    }
    if (!aiConsent) {
      toast.error('Please confirm consent to send files to Google Gemini for analysis.');
      return;
    }

    try {
      setProgress(15);
      setProcessingStep('Uploading job description...');
      const uploadedJob = await jobApi.upload(jdFiles, jdRawText, (pct) =>
        setProgress(Math.min(35, 10 + Math.round(pct * 0.25)))
      );

      let recruiterId: string | null = null;
      let detectedEmail = recruiterEmail.trim();
      let detectedName = recruiterName.trim();

      if (detectedEmail) {
        const valRes = await recruiterApi.validate({
          email: detectedEmail,
          recruiterName: detectedName,
          companyName: companyName.trim(),
        });
        if (valRes.recruiter) recruiterId = valRes.recruiter.id;
      }

      setProgress(65);
      const hasImages = jdFiles.some(
        (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)
      );
      setProcessingStep(
        hasImages
          ? 'Analyzing job description screenshot(s) with Gemini Vision...'
          : 'Analyzing job description with AI...'
      );
      const jobAnalysis = await jobApi.analyze(uploadedJob.job.id);
      if (hasImages && jobAnalysis.imageAnalysisMethod === 'gemini-vision') {
        toast.success('Image analyzed with Gemini Vision!');
      } else if (hasImages && jobAnalysis.imageAnalysisMethod === 'ocr+gemini') {
        toast.info('Image read via OCR and analyzed with AI.');
      }
      const jdEmail =
        (jobAnalysis.job.hrEmail && isValidEmailClient(jobAnalysis.job.hrEmail)
          ? jobAnalysis.job.hrEmail.trim()
          : '') ||
        (jobAnalysis.detectedEmails?.[0] && isValidEmailClient(jobAnalysis.detectedEmails[0])
          ? jobAnalysis.detectedEmails[0]
          : '');
      if (!detectedEmail && jdEmail) {
        detectedEmail = jdEmail;
        if (!recruiterId && jobAnalysis.jdRecruiter?.id) {
          recruiterId = jobAnalysis.jdRecruiter.id;
        }
        toast.success(`Detected HR email from JD: ${jdEmail}`);
      }
      if (!detectedName && jobAnalysis.job.hrName) {
        detectedName = jobAnalysis.job.hrName;
      }
      if (jobAnalysis.aiWarning) {
        toast.warning(jobAnalysis.aiWarning);
      }

      setProgress(85);
      setProcessingStep('Matching resume against job requirements...');
      const matchRes = await aiApi.matchJob({
        jobId: uploadedJob.job.id,
        resumeId: selectedResumeId,
        recruiterId,
        recipientEmail: detectedEmail,
        recruiterName: detectedName,
        allowDuplicate,
        aiConsent: true,
      });

      setProgress(100);
      await moveDraftJdImagesToApplication(
        'single',
        matchRes.application._id,
        jdFiles.filter(isImageFile)
      );
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      toast.success('Application analyzed successfully!');
      navigate(`/applications/${matchRes.application._id}/analysis`);
    } catch (err) {
      const parsed = extractApiError(err, 'Analysis failed.');
      if (parsed.code === 'DUPLICATE_APPLICATION') {
        toast.error(parsed.message);
      } else if (parsed.code === 'GEMINI_NOT_CONFIGURED') {
        toast.error('Gemini API key is required for AI matching. Check backend/.env.');
      } else {
        toast.error(parsed.message);
      }
    } finally {
      setProcessingStep(null);
      setProgress(0);
    }
  };

  const handleExtractAndSaveForm = async () => {
    const raw = formRawJd.trim();
    if (formImages.length === 0 && raw.length < 15) {
      toast.error('Paste the job post text or attach a screenshot containing the job details.');
      return;
    }
    setExtractingShortJd(true);
    setSavingForm(true);
    try {
      const { summary, imageAnalysisMethod } =
        formImages.length > 0
          ? await applicationApi.summarizeFormImage(formImages, raw)
          : { ...(await applicationApi.summarizeFormJd(raw)), imageAnalysisMethod: 'text' };
      const detectedUrl = (summary.portalUrl || formUrl).trim();
      const detectedRole = (summary.jobTitle || formRole).trim() || 'Form Application';
      const detectedCompany = (summary.companyName || formCompany).trim();
      const shortText = (summary.shortJdText || summary.shortSummary || '').trim();

      if (formImages.length > 0 && imageAnalysisMethod === 'gemini-vision') {
        toast.success('Screenshot analyzed with Gemini Vision!');
      }

      if (!detectedUrl) {
        // Fill fields so user can quickly paste just the missing link
        setFormShortJd(shortText);
        setFormKeySkills(summary.keySkills || []);
        if (detectedRole && !formRole.trim()) setFormRole(detectedRole);
        if (detectedCompany && !formCompany.trim()) setFormCompany(detectedCompany);
        toast.warning('No Google Form link was found. Paste the URL below and save.');
        return;
      }

      const normalizedUrl = detectedUrl.startsWith('http') ? detectedUrl : `https://${detectedUrl}`;
      const res = await applicationApi.logForm({
        portalUrl: normalizedUrl,
        jobTitle: detectedRole,
        companyName: detectedCompany,
        shortJd: shortText,
        notes: formNotes.trim(),
        markApplied: false,
        resumeId: selectedResumeId || null,
      });

      await moveDraftJdImagesToApplication(
        'form',
        res.application._id,
        formImages.filter(isImageFile)
      );
      toast.success('Extracted & saved! Open the Google Form, apply, then click "I submitted this form".');
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      navigate(`/applications/${res.application._id}`);
    } catch (err) {
      toast.error(extractApiError(err, 'Could not extract and save form application.').message);
    } finally {
      setExtractingShortJd(false);
      setSavingForm(false);
    }
  };

  const handleExtractShortJd = async () => {
    if (formImages.length === 0 && formRawJd.trim().length < 20) {
      toast.error('Upload/paste a screenshot or paste a job description (20+ characters) first.');
      return;
    }
    setExtractingShortJd(true);
    try {
      const { summary } =
        formImages.length > 0
          ? await applicationApi.summarizeFormImage(formImages, formRawJd.trim())
          : await applicationApi.summarizeFormJd(formRawJd.trim());
      setFormShortJd(summary.shortJdText || summary.shortSummary || '');
      setFormKeySkills(summary.keySkills || []);
      if (!formRole.trim() && summary.jobTitle) setFormRole(summary.jobTitle);
      if (!formCompany.trim() && summary.companyName) setFormCompany(summary.companyName);
      if (!formUrl.trim() && summary.portalUrl) setFormUrl(summary.portalUrl);
      toast.success('AI extracted key details into Short JD!');
    } catch (err) {
      toast.error(extractApiError(err, 'Could not extract Short JD.').message);
    } finally {
      setExtractingShortJd(false);
    }
  };

  const handleLogForm = async (openAndMarkApplied: 'open' | 'applied') => {
    const cleanUrl = formUrl.trim();
    if (!cleanUrl) {
      toast.error('Please paste the Google Form or portal link.');
      return;
    }
    if (!formRole.trim()) {
      toast.error('Please enter the job role / title.');
      return;
    }
    setSavingForm(true);
    try {
      const normalizedUrl = cleanUrl.startsWith('http') ? cleanUrl : `https://${cleanUrl}`;
      const res = await applicationApi.logForm({
        portalUrl: normalizedUrl,
        jobTitle: formRole.trim(),
        companyName: formCompany.trim(),
        shortJd: formShortJd.trim(),
        notes: formNotes.trim(),
        markApplied: openAndMarkApplied === 'applied',
        resumeId: selectedResumeId || null,
      });
      if (openAndMarkApplied === 'applied') {
        await clearDraftJdImages('form');
      } else {
        await moveDraftJdImagesToApplication(
          'form',
          res.application._id,
          formImages.filter(isImageFile)
        );
      }
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard-stats'] });
      if (openAndMarkApplied === 'open') {
        window.open(normalizedUrl, '_blank', 'noopener,noreferrer');
      }
      navigate(`/applications/${res.application._id}`);
    } catch (err) {
      toast.error(extractApiError(err, 'Could not save Google Form application.').message);
    } finally {
      setSavingForm(false);
    }
  };

  const handleBulkQueue = async () => {
    const blocks = bulkText
      .split(/\n---+\n/)
      .map((b) => b.trim())
      .filter(Boolean);
    if (blocks.length === 0) {
      toast.error('Paste one or more jobs separated by --- lines.');
      return;
    }

    const items = blocks.map((block) => {
      const lines = block.split('\n');
      const meta: Record<string, string> = {};
      const descLines: string[] = [];
      for (const line of lines) {
        const m = line.match(/^(company|title|email|recruiter)\s*:\s*(.+)$/i);
        if (m) meta[m[1].toLowerCase()] = m[2].trim();
        else descLines.push(line);
      }
      return {
        companyName: meta.company || 'Unavailable',
        jobTitle: meta.title || 'Unavailable',
        recipientEmail: meta.email || '',
        recruiterName: meta.recruiter || '',
        jobDescription: descLines.join('\n').trim(),
      };
    });

    setBulkSubmitting(true);
    try {
      const res = await bulkApi.queue({ resumeId: selectedResumeId, items });
      toast.success(res.message);
      queryClient.invalidateQueries({ queryKey: ['applications'] });
      navigate('/applications');
    } catch (err) {
      toast.error(extractApiError(err).message);
    } finally {
      setBulkSubmitting(false);
    }
  };

  const selectedResume = resumes.find((r) => r.id === selectedResumeId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-foreground">New application</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Add the job, the recruiter and your resume.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-border bg-card p-1">
          <button
            onClick={() => setMode('single')}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'single'
                ? 'bg-secondary text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Email / JD apply
          </button>
          <button
            onClick={() => setMode('form')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'form'
                ? 'bg-secondary text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Google Form / Portal
          </button>
          <button
            onClick={() => setMode('bulk')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              mode === 'bulk'
                ? 'bg-secondary text-primary'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Bulk queue
          </button>
        </div>
      </div>

      {configStatus && !configStatus.geminiConfigured && (
        <SetupNotice
          title="Google Gemini API key not detected"
          message="You can still upload files and extract document text locally, but structured AI matching and email generation require GEMINI_API_KEY in backend/.env."
          envVars={['GEMINI_API_KEY', 'GEMINI_MODEL']}
          actionTo="/settings"
          actionLabel="View setup checklist →"
        />
      )}

      {mode === 'single' ? (
        <>
          {/* 3-Column Upload Layout matching FFigma.pdf Page 3 */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* A. Job description */}
            <Card className="flex flex-col p-6">
              <h2 className="text-base font-semibold text-foreground">Job description</h2>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setJdDragActive(true);
                }}
                onDragLeave={() => setJdDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setJdDragActive(false);
                  const dropped = Array.from(e.dataTransfer.files);
                  setJdFiles((prev) => [...prev, ...dropped]);
                }}
                className={`mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-10 text-center transition-colors ${
                  jdDragActive
                    ? 'border-primary bg-secondary/50'
                    : 'border-border bg-background/40'
                }`}
              >
                <p className="text-sm font-semibold text-foreground">
                  Drop files or paste an image
                </p>
                <p className="mt-1.5 text-xs text-muted-foreground">
                  PDF, DOCX, TXT, PNG, JPG, WEBP
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => jdInputRef.current?.click()}
                >
                  Browse files
                </Button>
                <input
                  ref={jdInputRef}
                  type="file"
                  multiple
                  accept={JD_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) {
                      setJdFiles((prev) => [...prev, ...Array.from(e.target.files!)]);
                    }
                    e.target.value = '';
                  }}
                />
              </div>

              {jdFiles.length > 0 && (
                <div className="mt-3 space-y-2">
                  {jdFiles.map((file, idx) => (
                    <FilePreviewItem
                      key={`${file.name}-${file.lastModified}-${idx}`}
                      file={file}
                      onRemove={() => setJdFiles((prev) => prev.filter((_, i) => i !== idx))}
                    />
                  ))}
                </div>
              )}

              <details className="mt-3 text-xs">
                <summary className="cursor-pointer text-muted-foreground hover:text-foreground">
                  Or paste JD text directly
                </summary>
                <Textarea
                  className="mt-2 min-h-[84px] text-xs"
                  placeholder="Paste the job description text here..."
                  value={jdRawText}
                  onChange={(e) => setJdRawText(e.target.value)}
                />
              </details>
            </Card>

            {/* B. Recruiter — Role-only quick apply or manual HR details */}
            <Card className="flex flex-col p-6">
              <div>
                <h2 className="text-base font-semibold text-foreground">Recruiter</h2>
                <p className="mt-1 text-xs text-muted-foreground">
                  Have only HR email and job role? Fill below to generate directly for that role.
                </p>
              </div>

              <div className="mt-4 space-y-3 flex-1">
                <div className="space-y-1.5">
                  <Label htmlFor="recruiter-email" className="text-xs text-muted-foreground">
                    HR / Recruiter email
                  </Label>
                  <Input
                    id="recruiter-email"
                    type="email"
                    placeholder="hr@company.com"
                    value={recruiterEmail}
                    onChange={(e) => setRecruiterEmail(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="job-role" className="text-xs text-muted-foreground">
                    Job role
                  </Label>
                  <Input
                    id="job-role"
                    placeholder="e.g. React Developer, Software Intern"
                    value={jobRole}
                    onChange={(e) => setJobRole(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="company-name" className="text-xs text-muted-foreground">
                    Company name (optional)
                  </Label>
                  <Input
                    id="company-name"
                    placeholder="e.g. Nimbus Labs"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="recruiter-name" className="text-xs text-muted-foreground">
                    Recruiter name (optional)
                  </Label>
                  <Input
                    id="recruiter-name"
                    placeholder="e.g. Ananya Rao"
                    value={recruiterName}
                    onChange={(e) => setRecruiterName(e.target.value)}
                  />
                </div>
              </div>
            </Card>

            {/* C. Resume */}
            <Card className="flex flex-col p-6">
              <h2 className="text-base font-semibold text-foreground">Resume</h2>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setResumeDragActive(true);
                }}
                onDragLeave={() => setResumeDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setResumeDragActive(false);
                  const f = e.dataTransfer.files?.[0];
                  if (f) handleResumeUpload(f);
                }}
                className={`mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed px-4 py-10 text-center transition-colors ${
                  resumeDragActive
                    ? 'border-primary bg-secondary/50'
                    : 'border-border bg-background/40'
                }`}
              >
                <p className="text-sm font-semibold text-foreground">Drop your resume</p>
                <p className="mt-1.5 text-xs text-muted-foreground">PDF or DOCX</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  disabled={uploadingResume}
                  onClick={() => resumeInputRef.current?.click()}
                >
                  {uploadingResume ? 'Uploading...' : 'Browse files'}
                </Button>
                <input
                  ref={resumeInputRef}
                  type="file"
                  accept={RESUME_ACCEPT}
                  className="hidden"
                  onChange={(e) => {
                    handleResumeUpload(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </div>

              {selectedResume && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-background/60 px-3 py-2.5 text-xs font-medium text-foreground">
                  <FileText className="h-4 w-4 shrink-0 text-primary" />
                  <span className="truncate">
                    {selectedResume.originalFilename}
                    {selectedResume.isDefault ? ' (default)' : ''}
                  </span>
                </div>
              )}

              {resumes.length > 1 && (
                <div className="mt-3 space-y-1.5">
                  <Label htmlFor="resume-select" className="text-xs text-muted-foreground">
                    Switch saved resume
                  </Label>
                  <select
                    id="resume-select"
                    value={selectedResumeId}
                    onChange={(e) => setSelectedResumeId(e.target.value)}
                    className="h-9 w-full rounded-lg border border-input bg-card px-2.5 text-xs text-foreground"
                  >
                    {resumes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.originalFilename} {r.isDefault ? '(default)' : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </Card>
          </div>

          {/* Consent & Action Bar matching FFigma.pdf Page 3 */}
          <div className="space-y-4 pt-1">
            <div className="flex flex-wrap items-center gap-5 text-sm text-muted-foreground">
              <label className="inline-flex cursor-pointer items-center gap-2">
                <span>Your files are sent to Google Gemini for analysis.</span>
                <input
                  type="checkbox"
                  checked={aiConsent}
                  onChange={(e) => setAiConsent(e.target.checked)}
                  className="h-4 w-4 rounded border-input accent-primary"
                />
                <span className="font-medium text-foreground">I agree</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={allowDuplicate}
                  onChange={(e) => setAllowDuplicate(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-input accent-primary"
                />
                <span>Allow duplicate company/role</span>
              </label>
            </div>

            {processingStep && (
              <div className="max-w-md space-y-2 rounded-xl border border-border bg-card p-4">
                <div className="flex items-center gap-2 text-sm font-medium text-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span>{processingStep}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            <Button size="lg" onClick={handleAnalyze} disabled={Boolean(processingStep)}>
              {processingStep ? 'Analyzing...' : 'Analyze application'}
            </Button>
          </div>
        </>
      ) : mode === 'form' ? (
        /* Ultra-simple Google Form flow: Paste text -> AI extracts & saves -> Open form -> I submitted */
        <Card className="p-6 max-w-2xl space-y-5">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Paste job text to extract &amp; save
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Paste any WhatsApp, LinkedIn, or college message containing a Google Form link. AI
              will extract the role, company, skills, stipend, deadline, and form link — save it
              automatically — and take you straight to the <strong>Open Form</strong> &amp;{' '}
              <strong>I submitted this form</strong> buttons.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="form-raw-jd" className="text-xs font-semibold">
              Job post / message text
            </Label>
            <Textarea
              id="form-raw-jd"
              className="min-h-[140px] text-sm"
              placeholder="Paste the full job message here (including the forms.gle / docs.google.com/forms link)..."
              value={formRawJd}
              onChange={(e) => setFormRawJd(e.target.value)}
            />
          </div>

          {/* Screenshot upload / paste for Google Form job posts */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold">
              Or drop / paste job post screenshot(s)
            </Label>
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setFormImgDragActive(true);
              }}
              onDragLeave={() => setFormImgDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setFormImgDragActive(false);
                const dropped = Array.from(e.dataTransfer.files).filter(
                  (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(f.name)
                );
                if (dropped.length > 0) setFormImages((prev) => [...prev, ...dropped]);
                else toast.error('Only PNG, JPG, and WEBP screenshots are supported here.');
              }}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed px-4 py-4 transition-colors ${
                formImgDragActive
                  ? 'border-primary bg-secondary/50'
                  : 'border-border bg-background/40'
              }`}
            >
              <div className="flex items-center gap-3 text-xs">
                <ImageIcon className="h-5 w-5 shrink-0 text-primary" />
                <div>
                  <p className="font-medium text-foreground">
                    Upload or Ctrl/Cmd+V paste a screenshot
                  </p>
                  <p className="text-muted-foreground">PNG, JPG, WEBP · Analyzed with Gemini Vision</p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => formImgInputRef.current?.click()}
              >
                Browse image
              </Button>
              <input
                ref={formImgInputRef}
                type="file"
                multiple
                accept={IMAGE_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files) {
                    setFormImages((prev) => [...prev, ...Array.from(e.target.files!)]);
                  }
                  e.target.value = '';
                }}
              />
            </div>

            {formImages.length > 0 && (
              <div className="space-y-2">
                {formImages.map((file, idx) => (
                  <FilePreviewItem
                    key={`${file.name}-${file.lastModified}-${idx}`}
                    file={file}
                    onRemove={() => setFormImages((prev) => prev.filter((_, i) => i !== idx))}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              size="lg"
              disabled={
                extractingShortJd ||
                savingForm ||
                (formImages.length === 0 && formRawJd.trim().length < 15)
              }
              onClick={handleExtractAndSaveForm}
            >
              {extractingShortJd || savingForm ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extracting &amp; saving...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Extract &amp; Save Application
                </>
              )}
            </Button>
          </div>

          {/* Optional manual fallback if text had no form link or user only has a bare URL */}
          <details
            className="rounded-xl border border-border bg-background/40 p-4 text-sm"
            open={Boolean(formShortJd || formUrl)}
          >
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground hover:text-foreground">
              Or enter Form URL &amp; details manually
            </summary>

            <div className="mt-4 space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="form-url">Google Form / Portal URL *</Label>
                <Input
                  id="form-url"
                  type="url"
                  placeholder="https://docs.google.com/forms/d/e/..."
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="form-role">Job role *</Label>
                  <Input
                    id="form-role"
                    placeholder="e.g. Full Stack Intern"
                    value={formRole}
                    onChange={(e) => setFormRole(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="form-company">Company name (optional)</Label>
                  <Input
                    id="form-company"
                    placeholder="e.g. Nimbus Labs"
                    value={formCompany}
                    onChange={(e) => setFormCompany(e.target.value)}
                  />
                </div>
              </div>

              {(formShortJd || formKeySkills.length > 0) && (
                <div className="space-y-2">
                  <Label htmlFor="form-short-jd" className="text-xs font-medium text-primary">
                    Short JD
                  </Label>
                  {formKeySkills.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {formKeySkills.map((skill) => (
                        <span
                          key={skill}
                          className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-primary"
                        >
                          {skill}
                        </span>
                      ))}
                    </div>
                  )}
                  <Textarea
                    id="form-short-jd"
                    className="min-h-[84px] text-xs"
                    value={formShortJd}
                    onChange={(e) => setFormShortJd(e.target.value)}
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="form-notes">Personal notes (optional)</Label>
                <Input
                  id="form-notes"
                  placeholder="Referral details or reminders..."
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                />
              </div>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <Button
                  size="sm"
                  disabled={savingForm}
                  onClick={() => handleLogForm('open')}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Form &amp; Track
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={savingForm}
                  onClick={() => handleLogForm('applied')}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  I already applied
                </Button>
                {(formImages.length > 0 || formRawJd.trim().length >= 20) && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={extractingShortJd}
                    onClick={handleExtractShortJd}
                  >
                    Re-extract Short JD
                  </Button>
                )}
              </div>
            </div>
          </details>
        </Card>
      ) : (
        /* Optional Bulk Queue Module (Section 13) */
        <Card className="p-6 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Queue multiple applications for individual review
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Each entry becomes an independent Draft or Ready-to-Send application. Emails are
              never sent automatically. Separate jobs with a line containing <code>---</code>.
            </p>
          </div>
          <Textarea
            className="min-h-[220px] font-mono text-xs"
            placeholder={`Company: Nimbus Labs
Title: React Developer
Email: hr@nimbus.example
Recruiter: Ananya Rao
We are hiring a React and TypeScript developer...
---
Company: Kiteworks Studio
Title: Frontend Intern
Email: jobs@kite.example
Looking for a frontend intern comfortable with Tailwind CSS...`}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
          />
          <div className="flex items-center gap-3">
            <Button onClick={handleBulkQueue} disabled={bulkSubmitting}>
              {bulkSubmitting ? 'Queuing...' : 'Queue for review'}
            </Button>
            <span className="text-xs text-muted-foreground">
              Resume: {selectedResume?.originalFilename || 'Upload a resume first'}
            </span>
          </div>
        </Card>
      )}
    </div>
  );
}
