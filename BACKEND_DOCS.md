# HousePay — Backend Documentation (feature/backend)

**Author:** razzz-19 (Member 3 — Backend)
**Branch:** `feature/backend`
**Status:** ✅ Core complete & pushed — ready for Pull Request review

---

## 1. Database Schema / ERD

```
auth.users (Supabase Auth)
    │ id (uuid, PK)
    ▼
┌──────────────┐        ┌──────────────────┐
│   profiles   │        │    households    │
│──────────────│        │──────────────────│
│ id (PK, FK → │        │ id (PK)          │
│  auth.users) │        │ name             │
│ full_name    │        │ address          │
│ email        │        │ invite_code      │ ← unique, format HP-XXXXX
│ phone        │◄──┐    │ created_by (FK → profiles)
│ avatar_url   │   │    └────────┬─────────┘
└──────┬───────┘   │             │
       │           │             │ 1:N
       │ 1:N       │             ▼
       │    ┌──────┴────────────┴───┐
       │    │  household_members    │
       │    │───────────────────────│
       │    │ id (PK)               │
       │    │ household_id (FK)     │
       │    │ user_id (FK)          │
       │    │ role: treasurer|      │
       │    │       resident        │
       │    │ monthly_commitment    │
       │    │ joined_at             │
       │    │ UNIQUE(household,     │
       │    │        user)          │
       │    └───────────┬───────────┘
       │                │
       ▼ 1:N            ▼ 1:N
┌──────────────┐   ┌──────────────────┐
│    bills     │   │   notifications  │
│──────────────│   │──────────────────│
│ id (PK)      │   │ id (PK)          │
│ household_id │   │ user_id (FK)     │
│ created_by   │   │ household_id (FK)│
│ name         │   │ type             │
│ category     │   │ title            │
│ amount       │   │ message          │
│ billing_month│   │ is_read          │
│ due_date     │   └──────────────────┘
│ status:      │
│  pending|    │   ┌──────────────────┐
│  collecting| │   │ household_settings│
│  paid        │   │───────────────────│
│ source       │   │ household_id (PK) │
│ receipt_url  │   │ payment_qr_url    │
└──────┬───────┘   └───────────────────┘
       │ 1:N
       ▼
┌──────────────┐
│ bill_splits  │ ← bahagian setiap ahli
│──────────────│
│ id (PK)      │
│ bill_id (FK) │
│ user_id (FK) │
│ original_amt │
│ paid_amount  │
│ UNIQUE(bill, │
│        user) │
│ CHECK paid ≤ │
│      original│
└──────┬───────┘
       │ 1:N
       ▼
┌──────────────────────┐    ┌─────────────────────┐
│      payments        │    │ payment_allocations │
│──────────────────────│    │─────────────────────│
│ id (PK)              │◄───│ payment_id (FK)     │
│ household_id (FK)    │    │ bill_split_id (FK)  │
│ payer_id (FK)        │    │ allocated_amount    │
│ reference (unique)   │    │ UNIQUE(payment,     │
│ amount               │    │         split)      │
│ type: full|partial   │    └─────────────────────┘
│ source: fpx|receipt  │
│ status: pending_     │
│  verification|paid|  │
│  partially_paid|     │
│  rejected|manual_    │
│  review              │
│ receipt_url          │
│ ai_extracted_amount  │
│ ai_confidence        │
│ bank_name            │
│ transaction_date     │
│ confirmed_amount     │
│ confirmed_by (FK)    │
│ confirmed_at         │
└──────────────────────┘
```

---

## 2. Database Tables & Columns

### `profiles`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | = auth.users.id, ON DELETE CASCADE |
| full_name | text NOT NULL | |
| email | text NOT NULL | |
| phone | text | |
| avatar_url | text | |
| created_at / updated_at | timestamptz | default now() |

### `households`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | gen_random_uuid() |
| name | text NOT NULL | |
| address | text | |
| invite_code | text UNIQUE | CHECK format `^HP-[A-Z0-9]{5}$` |
| created_by | uuid FK → profiles | |
| created_at | timestamptz | |

### `household_members`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| household_id | uuid FK → households CASCADE | |
| user_id | uuid FK → profiles CASCADE | |
| role | text | CHECK: `treasurer` / `resident` |
| monthly_commitment | numeric(12,2) | |
| joined_at | timestamptz | |
| | | UNIQUE(household_id, user_id) |

### `bills`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| household_id | uuid FK → households CASCADE | |
| created_by | uuid FK → profiles | |
| name | text NOT NULL | |
| category | text | CHECK: House Rent / Electricity / Water / Internet / Household Supplies / Other Expenses |
| amount | numeric(12,2) | CHECK > 0 |
| billing_month | date | e.g. 2025-03-01 |
| due_date | date | |
| status | text | CHECK: pending / collecting / paid — auto-updated by trigger |
| source | text | manual / ai_scan |
| receipt_url | text | Supabase Storage path (belum guna lagi) |
| created_at / updated_at | timestamptz | |

### `bill_splits`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| bill_id | uuid FK → bills CASCADE | |
| user_id | uuid FK → profiles CASCADE | |
| original_amount | numeric(12,2) | share asal member |
| paid_amount | numeric(12,2) | default 0 |
| | | UNIQUE(bill_id, user_id) |
| | | CHECK: paid_amount ≤ original_amount |

### `payments`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| household_id | uuid FK | |
| payer_id | uuid FK → profiles | |
| reference | text UNIQUE | FPX-XXXXXXXX / RCP-XXXXXXXX |
| amount | numeric(12,2) | CHECK > 0 (bill subtotal, tanpa tax) |
| type | text | CHECK: full / partial |
| source | text | CHECK: fpx / receipt |
| status | text | CHECK: pending_verification / paid / partially_paid / rejected / manual_review |
| receipt_url | text | (Storage — belum guna) |
| ai_extracted_amount | numeric(12,2) | hint AI sahaja |
| ai_confidence | numeric(4,3) | |
| bank_name | text | |
| transaction_date | date | |
| confirmed_amount | numeric(12,2) | jumlah sebenar treasurer terima |
| confirmed_by | uuid FK → profiles | |
| confirmed_at | timestamptz | |
| created_at | timestamptz | |

### `payment_allocations`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| payment_id | uuid FK → payments CASCADE | |
| bill_split_id | uuid FK → bill_splits CASCADE | |
| allocated_amount | numeric(12,2) | CHECK > 0 |
| | | UNIQUE(payment_id, bill_split_id) |

### `notifications`
| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK → profiles CASCADE | |
| household_id | uuid FK | |
| type | text | CHECK: bill_published / payment_pending / payment_confirmed / deadline_reminder / manual_review / general |
| title / message | text | |
| is_read | boolean | default false |
| created_at | timestamptz | |

### `household_settings`
| Column | Type | Notes |
|---|---|---|
| household_id | uuid PK, FK → households | |
| payment_qr_url | text | (Storage — belum guna) |
| updated_at | timestamptz | |

### Functions & Triggers
- **`handle_new_user()`** — trigger pada `auth.users`: auto-create `profiles` row semasa signup
- **`update_bill_status()`** — trigger pada `bill_splits`: auto-set `bills.status` → `paid` bila semua splits settle, `collecting` bila ada bayaran, `pending` jika kosong
- **`my_household_ids()`** — helper security definer untuk RLS
- **`find_household_by_code(p_code)`** — security definer RPC untuk lookup invite code semasa join
- **RLS policies** — aktif pada semua 9 tables; treasurer-only untuk bill management & confirm; member tak boleh overpay (CHECK constraint)

---

## 3. Supabase Connection Setup

**Project URL:** `https://bkvqkxpiewewkpellvvt.supabase.co`

Client init (`src/lib/supabase.ts`):
```ts
import { createClient } from '@supabase/supabase-js';
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);
```

Dependencies: `@supabase/supabase-js` (dah dalam package.json branch feature/backend).

**Full schema reset:** run `supabase/schema.sql` dalam Supabase SQL Editor (satu kali sahaja — mengandungi tables + RLS + grants + triggers + realtime).

---

## 4. Backend Functions — SIAP

### `src/lib/auth.ts`
| Function | Fungsi |
|---|---|
| `signUp(fullName, email, password)` | Register + auto-profile (trigger) |
| `signIn(email, password)` | Login, returns session |
| `signOut()` | Logout |
| `createHousehold(name, address)` | Create house + generate unique `HP-XXXXX` code + creator jadi treasurer |
| `joinHousehold(inviteCode)` | Join via code (RPC `find_household_by_code`), jadi resident |
| `fetchMembership()` | household + role user semasa (route treasurer vs member) |

### `src/lib/bills.ts`
| Function | Fungsi |
|---|---|
| `fetchBills(householdId)` | Semua bill household (newest first) |
| `fetchSplits(householdId)` | Semua splits + nama member |
| `fetchMySplits(householdId)` | Splits user semasa sahaja |
| `createBillWithSplit(householdId, input)` | Create bill + auto equal-split kepada semua ahli semasa (rounding: ahli terakhir absorb remainder) |
| `deleteBill(billId)` | Padam bill (cascade splits) |
| `resplitBillEqually(billId)` | Re-split kepada roster semasa — untuk ahli yang join lepas bill dicipta; paid amount di-scale berkadaran |

### `src/lib/payments.ts`
| Function | Fungsi |
|---|---|
| `createPendingPayment(householdId, input)` | Insert payment `pending_verification` + rows `payment_allocations` |
| `fetchPayments(householdId)` | Senarai payment + nama payer (join + fallback) |
| `confirmPayment(paymentId, actualAmount)` | Treasurer confirm: apply kepada splits (capped di baki — tiada overpay), set status paid/partially_paid/manual_review, trigger update bill status |

### `src/lib/members.ts`
| Function | Fungsi |
|---|---|
| `fetchHouseMembersWithStatus(householdId, splits)` | Roster + commitment/paid/outstanding setiap ahli |

### `src/lib/supabase.ts`
| Function | Fungsi |
|---|---|
| `getMyMembership()` | Alias fetchMembership |
| `getHouseholdMembers(householdId)` | Roster asas |

### UI wiring dalam `src/HousePay.tsx`
- Auth & Onboarding → real auth
- Overview / Bills / MyBills → data dari DB (tiada lagi mock figures)
- PayBills → custom partial amounts + 2% service tax (UI-only)
- Payments (treasurer) → pending card universal (FPX & receipt) + confirm
- Members → roster sebenar dengan status
- Payment History → dari `payments` table

---

## 5. Functions BELUM SIAP (untuk teammate / fase depan)

| Item | Status | Nota |
|---|---|---|
| **Supabase Storage upload** | ❌ Belum | Resit & QR masih URL kosong. Perlu bucket + `uploadReceipt()`, `uploadQr()`, simpan path ke `payments.receipt_url` / `household_settings.payment_qr_url` |
| **Notifications dari DB** | ❌ Belum | Table sedia, UI masih hardcoded. Perlu insert notification bila: bill published / payment pending / confirmed; UI subscribe realtime |
| **Realtime subscription** | ❌ Belum | `supabase.channel().on('postgres_changes', ...)` untuk bills/payments — dashboard auto-refresh tanpa reload |
| **Custom split per member** | ❌ Belum | `createBillWithSplit` buat equal-split je. Modal UI ada custom mode tapi belum disambung |
| **Edit bill ke DB** | ❌ Belum | Edit-bill modal masih local state sahaja |
| **AI extraction sebenar** | ❌ Simulasi | `ai_extracted_amount` column sedia — menunggu Member 4 integrate API |
| **FPX gateway sebenar** | ❌ Simulasi | Perlu payment gateway (Billplz/ToyyibLN) + server-side confirm |
| **Service tax dalam DB** | ❌ UI-only | 2% tax dikira di UI; cadangan: column `service_tax` dalam `payments` |
| **Export CSV/report** | ❌ Belum | Reports page masih partial mock (charts hardcoded) |
| **Invite member by email** | ❌ Belum | Join cuma via code |
| **Password reset** | ❌ Belum | "Forgot password" belum berfungsi |

---

## 6. Environment Variables

Fail `.env` di root project (JANGAN commit):

```env
VITE_SUPABASE_URL=https://bkvqkxpiewewkpellvvt.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_XXXXXXXXXXXXXXXXXX
```

| Variable | Dari mana | Used by |
|---|---|---|
| `VITE_SUPABASE_URL` | Supabase Dashboard → Project Settings → API → Project URL | `src/lib/supabase.ts` |
| `VITE_SUPABASE_ANON_KEY` | Supabase Dashboard → Project Settings → API → publishable/anon key | `src/lib/supabase.ts` |
| `VITE_AI_API_KEY` | (akan datang) Member 4's AI service | AI scan/receipt feature |

❌ **Tidak perlu service-role key** — semua akses melalui anon key + RLS.
⚠️ `.env` di-gitignore. Template ada di `.env.example`.

---

## 7. Cara Frontend Retrieve & Update Data

### Pattern umum
Semua akses data melalui **service modules** dalam `src/lib/` — komponen React TIDAK query Supabase secara terus (kecuali 2 count query kecil). Pattern: component → lib function → supabase → RLS enforce → return typed data.

### Retrieve (Read)
```ts
// Bills treasurer:
const bills = await fetchBills(membership.household_id);   // DbBill[]

// Splits semua ahli (treasurer) atau diri sendiri (member):
const splits = await fetchSplits(householdId);   // dengan profiles.full_name
const mine   = await fetchMySplits(householdId);

// Payments + nama payer:
const payments = await fetchPayments(householdId);

// Roster + status:
const members = await fetchHouseMembersWithStatus(householdId, splits);
```
App-level: `useEffect` dalam `App()` call `fetchMembership()` + `refreshFromDb()` — state global: `householdBills`, `memberBills`, `records`, `membership`, `houseMembers`. Selepas mutation, `refreshFromDb()` dipanggil untuk reload semuanya.

### Insert
```ts
// Create bill + split (treasurer):
await createBillWithSplit(householdId, {
  name, category, amount, billingMonth: '2026-12-01', dueDate: '2026-12-25',
});

// Member submit payment:
await createPendingPayment(householdId, {
  amount: 50,                    // bill subtotal (tanpa tax)
  source: 'fpx' | 'receipt',
  type: 'full' | 'partial',
  allocations: [{ bill_split_id, allocated_amount }],
});
```

### Update
```ts
// Treasurer confirm (THE money flow):
const applied = await confirmPayment(paymentId, actualAmount);
// → bill_splits.paid_amount += applied (capped di baki)
// → payments.status → paid | partially_paid | manual_review
// → DB trigger auto-update bills.status

// Delete bill:
await deleteBill(billId);
```

### Auth
```ts
await signIn(email, password);          // session persist dalam localStorage
await fetchMembership();               // → { household_id, role, household_name, invite_code }
```

### RLS — apa yang frontend BOLEH/tak boleh
- Member: baca data household sendiri; buat payment untuk diri; **tak boleh** edit bills/splits orang lain
- Treasurer: create/edit/delete bills; confirm payments; edit splits
- Semua insert id di-generate client-side (`crypto.randomUUID()`) — RLS-safe pattern (insert + RETURNING diblok oleh RLS untuk non-member)

### Yang frontend perlu tahu (contract dengan backend)
1. `memberBills.id` di UI = **`bill_splits.id`** — allocations guna id ini
2. `payments.amount` = bill subtotal **tanpa** service tax (tax 2% UI-only buat masa ni)
3. Confirm hanya untuk status `pending_verification` — double-confirm akan throw
4. Status bill dikira oleh trigger DB — jangan set manual dari frontend
5. Kategori bills terhad pada 6 nilai (check constraint)

---

## Pull Request

**Ready for review:** branch `feature/backend` → `main`
Commits: auth setup, schema, Phase 2 (bills), Phase 3 (payments), custom partial + 2% tax, members roster, fixes (RLS policies, RPC join, resplit, approve card).

**Suggested PR title:** "Backend: Supabase auth, bills/payments database integration"
**Reviewer:** ketua project. **Jangan merge sendiri ke main.**

⚠️ Security note: tiada service-role key atau password dikongsi — semua melalui anon key + RLS.
