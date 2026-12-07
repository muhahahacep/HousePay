# HousePay — AI-Powered Shared Household Bill Management System

HousePay simplifies monthly bill management for university students and individuals living in shared rental houses. It gives house treasurers a single place to create bills, split them fairly, track who has paid, review payment receipts, and manage outstanding balances — while house members see exactly what they owe and pay with clear proof of payment.

> Developed for the **ILMUcode Jom Bina Hackathon**.

---

## Problem Statement

Managing shared household bills today is manual and messy:

- **Manual bill calculations** — treasurers recalculate each housemate's share by hand every month.
- **Difficulty tracking individual payments** — spreadsheets and memory are the usual "system".
- **Receipts scattered across messaging apps** — proof of payment is buried in WhatsApp/Telegram chats.
- **Late and incomplete payments** — no gentle reminders, no clear deadlines.
- **Unclear outstanding balances** — nobody is sure who still owes what.
- **Lack of transparent household financial records** — disputes happen because records aren't shared.

## Proposed Solution

HousePay provides a **centralised platform** where:

- The treasurer creates monthly bills once — the system **automatically splits** them across participating members (sen-safe rounding so shares always sum exactly to the bill total).
- Members select bills (individually or all), pay via **FPX** or external bank transfer, and **upload their receipt**.
- **AI-assisted bill scanning & receipt review** extracts amounts, providers and due dates from uploaded bill/receipt documents for the treasurer to compare against what was actually received.
- **Only the treasurer confirms** that real money arrived — confirmed amounts are then **automatically deducted** from outstanding balances.
- Both dashboards, payment history, notifications, and financial reports always reflect the same database-backed records.

## Key Features

### ✅ Completed & Tested

- **User authentication** — register, login, logout, session persistence (Supabase Auth).
- **Forgot / Reset password** — real email-based recovery with secure reset links.
- **Treasurer & House Member roles** — role-based dashboards and permissions (DB-enforced via RLS).
- **Create & join house** — unique `HP-XXXXX` household invitation codes.
- **Monthly bill management** — create, edit, delete bills with real database records.
- **Automatic bill splitting** — equal split across *selected* participants with correct rounding (e.g. RM100 ÷ 3 = RM33.34 + RM33.33 + RM33.33); custom split per participant.
- **Multiple bill selection** — members pick any combination of House Rent / Electricity / Water, or select all.
- **Full & partial payments** — with per-bill allocation and validation (no overpaying, no negative balances).
- **FPX checkout (simulated)** — bank selection flow ending in a pending-verification record.
- **Receipt upload** — image/PDF with preview, remove, progress, and validation.
- **AI Bill Scanner (real Gemini vision)** — upload a bill photo/PDF and Gemini extracts provider, category, amount and due date, with a verification step before saving and an honest manual-entry fallback when no API key is configured (never guesses amounts).
- **Treasurer payment confirmation** — actual received amount is applied to bill splits; insufficient amounts are approved as *partial* payments, never rejected.
- **Automatic outstanding balance deduction** — DB triggers keep bill statuses in sync.
- **Payment history** — every FPX/receipt transaction with amounts, allocation, balance after, type, source, and status.
- **Notifications** — database-backed with realtime updates, unread badge, mark-as-read / mark-all-as-read, auto-created on bill publish, receipt submission, and payment confirmation.
- **Financial reports** — collection rate, spending by category, transaction summary.
- **SDG section** — SDG 9 / 11 / 12 commitments on the landing page.

### 🔧 Partially Implemented / Planned

- **Receipt file storage** — receipt documents are referenced in the payments table; Supabase Storage wiring (private bucket + signed URLs) is planned (Member 4).
- **AI requests via server proxy** — the Gemini key currently lives in the frontend environment (`VITE_AI_API_KEY`); moving the AI call to a Supabase Edge Function with a server-side secret is the recommended next step for production.
- **Custom SMTP email** — password-reset emails currently use Supabase's built-in mailer (low daily limits).
- **Multi-month bill periods** — historical months render in the chart; editing past-month bills is not exposed.
- **Real payment processing** — HousePay intentionally records and verifies payments; it does not process bank transfers.

> There is **no House Fund feature** — HousePay is strictly about real household bills.

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript 5.7, Vite 8, Tailwind CSS v4 |
| Backend & Database | Supabase (PostgreSQL) — 9 tables, Row Level Security, triggers, Realtime |
| Authentication | Supabase Auth (email/password, password recovery) |
| File storage | Supabase Storage (planned — Member 4) |
| AI provider | Google Gemini (gemini-flash-latest, vision) — real bill/receipt extraction via `VITE_AI_API_KEY` |
| Payments | External FPX/bank transfer — no gateway; HousePay records & verifies, it does not process money |
| Deployment | Vercel (static build) — see [Deployment](#deployment) |
| Development tools | Node.js 22, pnpm/npm, oxfmt, Git + GitHub |

## System Architecture

```mermaid
flowchart LR
    subgraph Users
        T[House Treasurer]
        M[House Member]
    end
    subgraph HousePay[Vercel-hosted HousePay frontend]
        UI[React SPA]
        SVC[Service layer<br/>src/lib: auth, bills, payments, members, notifications]
    end
    subgraph Supabase
        AUTH[Supabase Auth]
        DB[(PostgreSQL + RLS<br/>profiles, households,<br/>household_members, bills,<br/>bill_splits, payments,<br/>payment_allocations,<br/>notifications, household_settings)]
        RT[Realtime]
        ST[Storage - planned]
    end
    AI[Google Gemini vision<br/>bill & receipt extraction]

    T -->|manage bills, confirm payments| UI
    M -->|select bills, upload receipts| UI
    UI --> SVC
    SVC --> AUTH
    SVC --> DB
    RT -->|live notifications & balances| UI
    SVC -.->|receipt files| ST
    SVC -.->|extract receipt data| AI
```

## System Workflow

1. **Register or log in** (Supabase Auth).
2. **Create or join a household** using the invite code.
3. The **treasurer creates monthly bills** (manually or via AI scan) and selects participating members.
4. The system **calculates individual amounts** (equal or custom split, sen-accurate).
5. **Members select bills** to pay — any combination or all outstanding bills.
6. Members **pay externally** — FPX checkout simulation or bank transfer using the treasurer's payment details.
7. Members **upload their payment receipt**.
8. **AI extracts** the bill/receipt details (Gemini vision); the user verifies and corrects the extracted values before saving.
9. The **treasurer confirms the actual received payment** — AI extraction is never treated as proof of a bank transaction.
10. The system **updates outstanding balances** automatically (full amounts → Paid, shortfalls → Partially Paid).
11. **Both dashboards, history, notifications and reports** update from the same database records.

## Sustainable Development Goals

HousePay aligns with the United Nations Sustainable Development Goals:

- **SDG 9 — Industry, Innovation and Infrastructure**: digital innovation through AI-powered bill scanning, intelligent receipt review, and automated household financial management.
- **SDG 11 — Sustainable Cities and Communities**: more organised, transparent, and sustainable shared living communities.
- **SDG 12 — Responsible Consumption and Production**: residents monitor utility expenses and build awareness of their electricity and water usage costs.

*HousePay is an independent student project. SDG icons and colours are referenced for illustration purposes only — HousePay is not officially endorsed by the United Nations, and no unmeasured environmental impact is claimed.*

## Installation Guide

**Prerequisites:** Node.js 22+, Git, a free [Supabase](https://supabase.com) project.

```bash
# 1. Clone the repository
git clone https://github.com/muhahahacep/HousePay.git
cd HousePay

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env
#    then fill in your Supabase project values (see below)

# 4. Create the database schema (first time only)
#    Supabase Dashboard -> SQL Editor -> paste supabase/schema.sql -> Run

# 5. Start the development server
npm run dev        # http://localhost:8443
```

Other commands:

```bash
npm run build      # production build to dist/
npm run preview    # serve the production build locally
npm run format     # format with oxfmt
```

Type checking: `npx tsc --noEmit`

## Environment Variables

Copy `.env.example` to `.env` and fill in your values — **never commit `.env`**:

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Your Supabase project URL (e.g. `https://xxxxx.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Supabase publishable/anon key (safe for frontend, RLS protects data) |
| `VITE_AI_API_KEY` | Google Gemini API key (free tier works) — enables real AI Bill Scanner; without it the scanner falls back to manual entry |

> Only the anon/publishable key is used. No service-role keys exist in this repository or the frontend.

## Demo Guide

An isolated demo household — **"Rumah Sewa Harmoni"** (Nilai, Negeri Sembilan) — with **six users** is prepared for judging, demo recordings and testing. It is fully separate from any real household data, and re-running the seed never duplicates records.

**To set it up**, the Supabase project owner creates the six auth users (emails listed in `supabase/seed-demo.sql`), replaces the UUID placeholders in that file, and runs it in the SQL Editor. Demo credentials are then shared privately with judges (never committed to this repository).

| Member | Role | December payment scenario |
|---|---|---|
| Ahmad Hakim | Treasurer | Fully paid (RM240); confirms payments |
| Muhammad Danish | Member | Fully paid (RM240) |
| Adam Irfan | Member | Partially paid (RM100 of RM240) |
| Aiman Faris | Member | Unpaid (RM240 outstanding) |
| Haziq Amir | Member | Receipt pending verification (RM80) |
| Luqman Hakimi | Member | Partially paid (RM120 of RM240) |

December bills: House Rent RM1,200 + Electricity RM180 + Water RM60 = **RM1,440** (RM240 commitment each). Historical bills for July–November 2026 (fully paid) provide real chart data for the monthly expenses graph.

**December household summary:** Billed RM1,440 · Confirmed RM700 · Outstanding RM740 · Pending verification RM80 · Collection rate 48.61%

**Suggested judge walkthrough:**

1. *Treasurer view* (Ahmad Hakim) — dashboard totals, real monthly expenses chart, bill management, payment verification queue (Haziq's pending receipt), AI receipt review, financial reports.
2. *AI Bill Scanner* — upload a photo of any utility bill; Gemini extracts provider, amount and due date; verify the extracted values, select participating members, save (split automatically).
3. *Member view* (Adam Irfan) — outstanding balances, select bills, partial payment flow, upload receipt.
4. *Full loop* — Haziq's pending receipt → Ahmad confirms the actual amount → outstanding balances update on both dashboards, notifications arrive in realtime, payment history records the transaction.

## Team Contributions

| Member | Role | Contributions |
|---|---|---|
| *[Project Leader name]* | Project Leader | Frontend, UI/UX, system integration, GitHub management, deployment |
| *[Member 2 name]* | Authentication & Household Mgmt | Auth flows, household creation/joining |
| razzz-19 | Backend, Database & Financial Logic | Supabase schema, RLS, split/payment services, confirm triggers |
| Jeebah-14 | AI Integration | Real Gemini vision bill/receipt extraction, retry handling, manual fallback |

## Deployment

The app builds to a static bundle (`npm run build` → `dist/`) and is deployed on **Vercel**:

1. Import the GitHub repository into Vercel (framework auto-detected: Vite).
2. Set environment variables `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_AI_API_KEY` in the Vercel project settings.
3. Deploy — every merge to `main` auto-deploys.

> **Live URL:** to be added after the first production deployment.

### Supabase configuration for the live site (manual, one-time)

In **Supabase Dashboard → Authentication → URL Configuration**:

- **Site URL:** your Vercel URL (e.g. `https://housepay.vercel.app`) — use `http://localhost:8443` while developing locally.
- **Redirect URLs:** add both `http://localhost:8443/**` and your Vercel URL followed by `/**` (e.g. `https://housepay.vercel.app/**`). Avoid broader wildcards.

These are required so password-reset emails redirect users to the correct site (HousePay uses `window.location.origin`-based redirects, so the same build works on any host). Note: Supabase's built-in SMTP has low daily email limits — configure custom SMTP (Authentication → Emails) if reset emails are throttled during judging.
