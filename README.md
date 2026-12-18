# Mansitk: منصتك

A study platform for Egyptian secondary-school students: a searchable PDF library, video reviews, courses, quizzes, study notes and support: wrapped in an installable, offline-capable web app.

Live: https://www.mansitk.workers.dev

---

## What it does

- **Library**: hundreds of books, summaries and ministry assessments, filterable by grade, track, term and material type, with an in-app PDF reader, download, and "save to device" for offline reading.
- **Reviews & videos**: curated video playlists per subject, played inside the platform.
- **Courses & quizzes**: course pages with lessons and graded quizzes.
- **Student tools**: quick notes, private messages with teachers, announcements, and a study-progress dashboard.
- **Support**: a support channel plus direct WhatsApp contact.
- **Admin console**: content management (books, videos, teachers, courses, quizzes), student management, activity log, analytics, AI-usage stats, and a password-reset queue that issues recovery links without ever exposing them in the browser.
- **Installable PWA**: home-screen install, standalone display, offline shell, and per-book offline storage.

## Tech stack

| Layer | Choice |
| --- | --- |
| UI | React 19 + TypeScript, Tailwind CSS, Radix/shadcn components |
| Framework | TanStack Start (file-based routing, SSR) built with Vite and Nitro |
| Hosting | Cloudflare Workers (static assets + SSR worker) |
| Database & auth | Supabase (Postgres, Row Level Security, phone-based accounts) |
| File storage | Cloudflare R2 for books, videos and course files (private bucket, short-lived signed URLs); Supabase Storage for avatars |
| AI | Gemini and Groq APIs behind server functions |

## Getting started

Requirements: Node.js 20+, npm, a Supabase project, and an R2 bucket.

```bash
npm install
cp .env.example .env    # then fill in the values below
npm run dev             # http://localhost:8080
```

### Environment variables

| Variable | Scope | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | client | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | client | Supabase anon/publishable key |
| `SUPABASE_URL` | server | Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | server | Supabase anon key (RLS-scoped reads) |
| `SUPABASE_SERVICE_ROLE_KEY` | server | Service role key: server-only, never shipped to the client |
| `R2_ACCOUNT_ID` | server | Cloudflare account id for R2 |
| `R2_ACCESS_KEY_ID` / `R2_SECRET_ACCESS_KEY` | server | R2 API token credentials |
| `R2_BUCKET` | server | Bucket name (default `books`) |
| `R2_ENDPOINT` | server | Optional explicit S3 endpoint |
| `CRON_SECRET` | server | Shared secret for the internal scheduled endpoint |
| `GEMINI_API_KEY`, `GROQ_API_KEY` | server | AI assistant providers |
| `VITE_SUPER_ADMIN_EMAIL` | client | Optional label for the super-admin account |

Secrets live only in Worker environment variables (`wrangler secret put` / deploy vars). Nothing sensitive is committed.

## Scripts

```bash
npm run dev       # dev server
npm run build     # production build (.output/)
npm run preview   # preview the built app
npm run lint      # eslint
npm run format    # prettier
```

Deploy:

```bash
npm run build
npx wrangler deploy            # Cloudflare Worker "www"
```

A separate Worker in `cron-worker/` runs the scheduled job every five minutes (it calls the app's protected `/api/reset-cron` endpoint through a service binding).

## Project structure

```
src/
  routes/                 file-based routes
    _authenticated/       signed-in area (library, reader, admin, account, …)
    api/                  server routes (scheduled jobs, internal endpoints)
    auth.tsx              phone sign-in / sign-up
  components/             UI components (AppShell, PdfViewer, admin panels, PWA helpers)
  lib/                    domain logic, server functions, helpers
  integrations/supabase/  Supabase client, types, auth middleware
public/
  manifest.webmanifest    PWA manifest
  sw.js                   service worker (shell cache + offline books + push)
  offline-fallback.html   offline navigation fallback
  icons/                  app icons (192, 512, maskable)
supabase/migrations/      SQL migrations (apply in order)
cron-worker/              scheduled Worker that triggers the reset queue
```

## Database and storage

- All schema changes are additive SQL migrations in `supabase/migrations/`, applied in filename order.
- Row Level Security is enabled on every table; admin-only operations check the `user_roles` table.
- Files never pass through the app server for normal downloads: the client receives a short-lived signed R2 URL.
- Accounts are phone-based (`s<phone>@…`); recovery links are generated server-side and delivered out-of-band, never returned to a browser.

## Progressive web app

- `manifest.webmanifest` declares the name, icons, theme colour and `display: standalone`.
- `public/sw.js` caches the app shell and static assets, serves a network-first strategy for navigations, and **never** caches `/admin`, `/api`, `/auth` or `/reset-password`; cross-origin requests are ignored entirely.
- Books saved by the student are stored in Cache Storage (`mansitk-books`) with metadata in IndexedDB, so they open with no connection.
- The service worker also handles `push` and `notificationclick`.

## License

Proprietary. All rights reserved. No part of this repository may be copied, redistributed or reused without written permission from the owner.
