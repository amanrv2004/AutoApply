import { Link } from 'react-router-dom';
import {
  FileText,
  ScanEye,
  Sparkles,
  MailCheck,
  ShieldCheck,
  BarChart3,
  Moon,
  Sun,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

const STEPS = [
  { num: '1. Upload', desc: 'Job post, recruiter contact and resume' },
  { num: '2. Review', desc: 'Check details and your match score' },
  { num: '3. Approve', desc: 'Edit the email before it goes' },
  { num: '4. Track', desc: 'Follow every application' },
];

const FEATURES = [
  {
    icon: ScanEye,
    title: 'Multimodal JD & Screenshot Parsing',
    desc: 'Upload PDFs, DOCX, TXT, or LinkedIn and career-page screenshots — paste directly from your clipboard.',
  },
  {
    icon: MailCheck,
    title: 'Recruiter Email Detection',
    desc: 'Detects emails from contact screenshots, flags unclear text instead of guessing, and lets you confirm every recipient.',
  },
  {
    icon: Sparkles,
    title: 'Transparent Resume Matching',
    desc: 'Breaks down your 0–100 score across Skills, Experience, and Education without inventing facts.',
  },
  {
    icon: FileText,
    title: 'Original Resume Preservation',
    desc: 'Your original PDF or DOCX resume is kept untouched and attached verbatim to your Gmail application.',
  },
  {
    icon: ShieldCheck,
    title: 'Explicit Approval & OAuth Security',
    desc: 'Nothing is ever sent automatically. Gmail OAuth tokens are encrypted at rest with AES-256-GCM.',
  },
  {
    icon: BarChart3,
    title: 'Full Application Tracking',
    desc: 'Track drafts, sent emails, failures, interviews, and recruiter responses in one clean dashboard.',
  },
];

export function LandingPage() {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Top Navbar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <Link to="/" className="text-lg font-bold tracking-tight text-primary">
          AutoApply AI
        </Link>
        <div className="flex items-center gap-3">
          <button
            onClick={toggleTheme}
            className="rounded-lg p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-label="Toggle theme"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
          {user ? (
            <Link to="/dashboard">
              <Button size="sm">Open Dashboard</Button>
            </Link>
          ) : (
            <>
              <Link to="/login">
                <Button variant="ghost" size="sm">
                  Sign in
                </Button>
              </Link>
              <Link to="/register">
                <Button size="sm">Get started</Button>
              </Link>
            </>
          )}
        </div>
      </header>

      {/* Hero Section — matching FFigma.pdf Page 1 */}
      <section className="mx-auto max-w-5xl px-6 pb-20 pt-16 text-center sm:pt-24">
        <h1 className="mx-auto max-w-3xl text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-[54px] lg:leading-[1.12]">
          Your AI-Powered Job Application Assistant
        </h1>
        <p className="mx-auto mt-5 max-w-xl text-base leading-relaxed text-muted-foreground sm:text-lg">
          Upload your job description, let AI personalize your application, and send professional
          emails with your resume in just a few clicks.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link to={user ? '/new-application' : '/register'}>
            <Button size="lg" className="px-7">
              Get started
            </Button>
          </Link>
          <a href="#features">
            <Button size="lg" variant="outline" className="px-7">
              Explore features
            </Button>
          </a>
        </div>

        {/* 4 Step Cards — FFigma.pdf Page 1 */}
        <div className="mt-20 grid grid-cols-1 gap-4 text-left sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step) => (
            <Card key={step.num} className="p-6 transition-shadow hover:shadow-md">
              <h2 className="text-base font-semibold text-foreground">{step.num}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{step.desc}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* Features Section */}
      <section id="features" className="border-t border-border bg-card/50 py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Built for real job seekers
            </p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">
              Upload. Analyze. Approve. Send. Track.
            </h2>
            <p className="mt-3 text-sm text-muted-foreground sm:text-base">
              Every step is transparent, editable, and under your control. Zero spam, zero
              hallucinated experience.
            </p>
          </div>

          <div className="mt-14 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <Card key={title} className="p-6">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-secondary text-primary">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-foreground">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{desc}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Technology Highlights & Final CTA */}
      <section className="mx-auto max-w-5xl px-6 py-20 text-center">
        <div className="flex flex-wrap items-center justify-center gap-2.5 text-xs font-medium text-muted-foreground">
          {['React + TypeScript', 'Node.js & Express', 'MongoDB', 'Google Gemini Vision', 'LangChain', 'Gmail API OAuth 2.0', 'Tesseract OCR'].map(
            (tech) => (
              <span
                key={tech}
                className="rounded-full border border-border bg-card px-3.5 py-1.5"
              >
                {tech}
              </span>
            )
          )}
        </div>

        <h2 className="mt-10 text-3xl font-bold tracking-tight">
          Apply Smarter. Save Time. Get Hired.
        </h2>
        <p className="mx-auto mt-3 max-w-lg text-sm text-muted-foreground sm:text-base">
          Create your account, upload your default resume, connect Gmail, and send tailored
          applications in minutes.
        </p>
        <div className="mt-7">
          <Link to={user ? '/dashboard' : '/register'}>
            <Button size="lg" className="px-8">
              {user ? 'Go to Dashboard' : 'Create free account'}
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 px-6 text-xs text-muted-foreground sm:flex-row">
          <span className="font-semibold text-foreground">AutoApply AI</span>
          <span>Apply Smarter. Save Time. Get Hired.</span>
          <span>Built with privacy &amp; explicit user approval first.</span>
        </div>
      </footer>
    </div>
  );
}
