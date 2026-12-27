# AutoApply AI

**Apply Smarter. Save Time. Get Hired.**

An AI-powered, production-ready MERN job application automation platform built around the workflow:

**Upload → Extract → Analyze → Match → Generate → Preview → Approve → Send → Track**

No email is ever sent without explicit user approval.

---

## Features

- **Landing Page, Auth & Profile Management** — JWT authentication (HTTP-only cookie + Bearer token), bcrypt password hashing, protected routes, reusable signature profile (LinkedIn, GitHub, Portfolio, phone, summary).
- **Multimodal Job Description Upload** — Drag & drop, browse, multiple files, or paste screenshots straight from clipboard (`PDF`, `DOC`, `DOCX`, `TXT`, `PNG`, `JPG`, `JPEG`, `WEBP`).
- **Recruiter Email Extraction** — Gemini Vision + Tesseract OCR fallback, email validation, multi-email selection, unclear-image warnings (never guesses emails), portal-only job detection.
- **Resume Management** — Upload multiple `PDF`/`DOCX` resumes, set a default, parse structured profile with AI, download or delete. Original resume files are preserved untouched and attached verbatim.
- **Transparent AI Matching (LangChain + Gemini)** — Structured JSON output scoring 0–100 across **Skills (50)**, **Experience (30)**, and **Education (20)** with matching, partial, and missing skill chips.
- **Personalized Email Generator & Gmail-Style Editor** — Generates concise 120–200 word emails using only genuine candidate facts. Edit recipient, subject, body, attachment, save drafts, regenerate with custom tone/greeting/instructions, and confirm before sending.
- **Gmail OAuth 2.0 Integration** — Minimum necessary scopes (`gmail.send`, `userinfo.email`, `openid`), AES-256-GCM encrypted token storage, automatic token refresh, MIME message construction with attachments, atomic duplicate-send lock.
- **Application Tracking Dashboard** — Overview metrics, recent applications, full search/filter/status tracking, notes, retry failed emails, delete applications, and optional bulk queue (always requires individual approval).
- **Security Hardening** — Helmet headers, CORS whitelist, rate limiting, Mongo operator stripping, magic-byte file content validation, prompt-injection delimiters, audit logging.

---

## Project Structure

```
Auto Send/
├── .env.example
├── package.json
├── backend/
│   ├── src/
│   │   ├── config/         # env & MongoDB connection
│   │   ├── controllers/    # REST route handlers
│   │   ├── middleware/     # auth, multer upload, rate limit, validation, errors
│   │   ├── models/         # Mongoose schemas (User, Resume, Job, Recruiter, Application, GmailAccount, EmailTemplate, AuditLog)
│   │   ├── routes/         # Express route modules
│   │   ├── services/       # File parser, OCR, Gemini/LangChain, AI pipeline, Gmail OAuth/MIME, Audit
│   │   ├── utils/          # AES-256-GCM crypto, magic-byte validation, MIME builder, email/portal detection, sanitization
│   │   └── validators/     # Zod request schemas
│   └── tests/              # Automated unit & API tests (node:test)
└── frontend/
    └── src/
        ├── components/     # Shadcn-style UI components, StatusBadge, ConfirmDialog, SetupNotice
        ├── context/        # AuthContext, ThemeContext
        ├── layouts/        # DashboardLayout (responsive sidebar)
        ├── pages/          # Landing, Auth, Overview, New Application, Analysis, Email Preview, Applications, Resumes, Templates, Gmail, Profile, Settings
        ├── services/       # Typed Axios API client
        ├── types/          # TypeScript interfaces
        └── utils/          # Formatting & validation helpers
```

---

## Setup Instructions

### 1. Prerequisites

- **Node.js** 18+ (tested on Node 26)
- **MongoDB** running locally (`mongodb://127.0.0.1:27017/autoapply_ai`) or a **MongoDB Atlas** URI

### 2. Install Dependencies

```bash
cd backend && npm install
cd ../frontend && npm install
```

### 3. Configure Environment Variables

Copy the separate env examples into `backend/.env` and `frontend/.env`:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Generate secure secrets:

```bash
# JWT secret
openssl rand -base64 32

# TOKEN_ENCRYPTION_KEY (exactly 64 hex chars for AES-256-GCM)
openssl rand -hex 32
```

Required keys:
- `MONGODB_URI`
- `JWT_SECRET`
- `TOKEN_ENCRYPTION_KEY`
- `GEMINI_API_KEY` (and optional `GEMINI_MODEL`, default `gemini-3.5-flash-lite`)
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`

> **Note:** If `GEMINI_API_KEY` or Gmail OAuth credentials are missing, AutoApply AI clearly displays a configuration notice in the UI and returns HTTP `503` instead of faking AI output or simulating email delivery.

### 4. Google OAuth 2.0 / Gmail API Setup

1. Open [Google Cloud Console](https://console.cloud.google.com/) and create or select a project.
2. Go to **APIs & Services → Library**, search for **Gmail API**, and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal for Workspace).
   - Add app name (`AutoApply AI`) and your support email.
   - Add scopes: `.../auth/gmail.send` and `.../auth/userinfo.email`.
   - Under **Test users**, add the Gmail address(es) you will connect during development.
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**
   - Authorized JavaScript origins: `http://localhost:5173`
   - Authorized redirect URIs: `http://localhost:5001/api/gmail/callback`
5. Copy **Client ID** and **Client Secret** into `.env` as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

### 5. Run in Development

In two terminals:

```bash
# Terminal 1 — Backend API (port 5001)
cd backend && npm run dev

# Terminal 2 — Frontend (port 5173)
cd frontend && npm run dev
```

Open [http://localhost:5173](http://localhost:5173).

### 6. Run Tests & Production Build

```bash
# Frontend TypeScript check & production build
cd frontend && npm run build
```

---

## Security & Privacy Notes

- Never commit `.env` or real API keys.
- Uploaded resumes and job descriptions are stored outside public static routes and accessed only through authenticated owner-checked API endpoints.
- Uploaded documents and screenshots are treated as untrusted data inside `<untrusted_data>` delimiters to mitigate prompt injection.
- Gmail OAuth tokens are encrypted at rest with **AES-256-GCM** and revoked on disconnect.
- Atomic status locking (`Sending` → `Sent`/`Failed`) prevents duplicate emails from repeated clicks.
# AutoApply
