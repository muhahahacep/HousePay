-- ============================================================
-- HousePay Database Schema for Supabase (PostgreSQL)
-- Run this in: Supabase Dashboard -> SQL Editor -> New query
-- ============================================================

-- 1. PROFILES (one per authenticated user, linked to auth.users)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null,
  phone text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. HOUSEHOLDS (each house has a unique invite code, e.g. HP-8K4M2)
create table public.households (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text,
  invite_code text not null unique,
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);

-- Code format helper: HP-XXXXX (uppercase letters/digits)
alter table public.households
  add constraint invite_code_format check (invite_code ~ '^HP-[A-Z0-9]{5}$');

-- 3. HOUSEHOLD_MEMBERS (links users to houses; one role per house)
create table public.household_members (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'resident' check (role in ('treasurer','resident')),
  monthly_commitment numeric(12,2),
  joined_at timestamptz not null default now(),
  unique (household_id, user_id)
);

-- 4. BILLS (household-level bill created by the treasurer)
create table public.bills (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  created_by uuid not null references public.profiles(id),
  name text not null,
  category text not null check (category in (
    'House Rent','Electricity','Water','Internet',
    'Household Supplies','Other Expenses')),
  amount numeric(12,2) not null check (amount > 0),
  billing_month date not null,          -- e.g. 2025-03-01 (first of month)
  due_date date not null,
  status text not null default 'pending' check (status in ('pending','collecting','paid')),
  source text default 'manual',         -- 'manual' or 'ai_scan'
  receipt_url text,                     -- uploaded bill document (Supabase Storage)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index bills_household_idx on public.bills (household_id, billing_month);

-- 5. BILL_SPLITS (each member's share of a bill — created when bill is published)
create table public.bill_splits (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.bills(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  original_amount numeric(12,2) not null check (original_amount >= 0),
  paid_amount numeric(12,2) not null default 0 check (paid_amount >= 0),
  unique (bill_id, user_id),
  -- a member can never pay more than their share
  constraint paid_not_exceed check (paid_amount <= original_amount)
);

create index bill_splits_user_idx on public.bill_splits (user_id);

-- 6. PAYMENTS (one row per FPX transaction or uploaded receipt)
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  payer_id uuid not null references public.profiles(id),
  reference text not null unique,       -- FPX-XXXXXXXX or RCP-XXXXXXXX
  amount numeric(12,2) not null check (amount > 0),
  type text not null check (type in ('full','partial')),
  source text not null check (source in ('fpx','receipt')),
  status text not null default 'pending_verification'
    check (status in ('pending_verification','paid','partially_paid','rejected','manual_review')),
  -- receipt fields (null for FPX)
  receipt_url text,
  ai_extracted_amount numeric(12,2),
  ai_confidence numeric(4,3),
  -- FPX fields (null for receipts)
  bank_name text,
  transaction_date date,
  confirmed_amount numeric(12,2),       -- what the treasurer actually received
  confirmed_by uuid references public.profiles(id),
  confirmed_at timestamptz,
  created_at timestamptz not null default now()
);

create index payments_household_idx on public.payments (household_id, status);
create index payments_payer_idx on public.payments (payer_id);

-- 7. PAYMENT_ALLOCATIONS (how each payment is spread across bill splits)
create table public.payment_allocations (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete cascade,
  bill_split_id uuid not null references public.bill_splits(id) on delete cascade,
  allocated_amount numeric(12,2) not null check (allocated_amount > 0),
  unique (payment_id, bill_split_id)
);

-- 8. NOTIFICATIONS
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  household_id uuid references public.households(id) on delete cascade,
  type text not null check (type in (
    'bill_published','payment_pending','payment_confirmed',
    'deadline_reminder','manual_review','general')),
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index notifications_user_idx on public.notifications (user_id, is_read);

-- 9. QR SETTINGS (treasurer's DuitNow QR per household)
create table public.household_settings (
  household_id uuid primary key references public.households(id) on delete cascade,
  payment_qr_url text,
  updated_at timestamptz not null default now()
);

-- ============================================================
-- FUNCTIONS & TRIGGERS (keep data consistent automatically)
-- ============================================================

-- Auto-create a profile whenever a new user signs up (Supabase Auth)
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, email)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', 'User'), new.email);
  return new;
end; $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Auto-update bill status from its splits:
--   all splits fully paid -> 'paid'
--   some money collected  -> 'collecting'
create or replace function public.update_bill_status()
returns trigger language plpgsql as $$
declare
  b_bill uuid;
begin
  if tg_table_name = 'bill_splits' then
    select bill_id into b_bill from public.bill_splits where id = new.id;
  else
    b_bill = new.bill_id;
  end if;

  update public.bills b set
    status = case
      when s.total_original > 0 and s.total_paid >= s.total_original then 'paid'
      when s.total_paid > 0 then 'collecting'
      else 'pending'
    end,
    updated_at = now()
  from (
    select sum(original_amount) as total_original, sum(paid_amount) as total_paid
    from public.bill_splits where bill_id = b_bill
  ) s
  where b.id = b_bill;

  return null;
end; $$;

create trigger bill_splits_update_bill
  after insert or update on public.bill_splits
  for each row execute function public.update_bill_status();

-- ============================================================
-- ROW LEVEL SECURITY (users only see their own household's data)
-- ============================================================

alter table public.profiles enable row level security;
alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.bills enable row level security;
alter table public.bill_splits enable row level security;
alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.notifications enable row level security;
alter table public.household_settings enable row level security;

-- Helper: households the current user belongs to
create or replace function public.my_household_ids()
returns setof uuid language sql security definer stable as $$
  select household_id from public.household_members
  where user_id = auth.uid()
$$;

-- Profiles: anyone logged in can read; users update only their own
create policy "read profiles" on public.profiles
  for select to authenticated using (true);
create policy "update own profile" on public.profiles
  for update to authenticated using (auth.uid() = id);

-- Households: members can read their own household
create policy "read own households" on public.households
  for select to authenticated
  using (
    created_by = auth.uid()
    or id in (select public.my_household_ids())
  );
create policy "creator can update household" on public.households
  for update to authenticated using (created_by = auth.uid());
create policy "users can create households"
  on public.households for insert to authenticated
  with check (created_by = auth.uid());

-- Members: see the roster of your household(s)
create policy "read household members" on public.household_members
  for select to authenticated using (household_id in (select public.my_household_ids()));
create policy "users can join households"
  on public.household_members for insert to authenticated
  with check (user_id = auth.uid());
create policy "members can remove themselves"
  on public.household_members for delete to authenticated
  using (user_id = auth.uid());

-- Bills: readable by household members; writable by the treasurer only
create policy "read household bills" on public.bills
  for select to authenticated using (household_id in (select public.my_household_ids()));
create policy "treasurer manages bills" on public.bills
  for all to authenticated using (
    household_id in (select public.my_household_ids())
    and exists (
      select 1 from public.household_members hm
      where hm.household_id = bills.household_id
        and hm.user_id = auth.uid() and hm.role = 'treasurer'
    )
  );

-- Bill splits: members read their own household's splits;
-- treasurer inserts/updates (splitting happens at bill creation)
create policy "read household splits" on public.bill_splits
  for select to authenticated using (
    bill_id in (
      select b.id from public.bills b
      where b.household_id in (select public.my_household_ids())
    )
  );
create policy "treasurer inserts splits" on public.bill_splits
  for insert to authenticated with check (
    exists (
      select 1 from public.bills b
      join public.household_members hm on hm.household_id = b.household_id
      where b.id = bill_splits.bill_id
        and hm.user_id = auth.uid() and hm.role = 'treasurer'
    )
  );
create policy "treasurer updates splits" on public.bill_splits
  for update to authenticated using (
    exists (
      select 1 from public.bills b
      join public.household_members hm on hm.household_id = b.household_id
      where b.id = bill_splits.bill_id
        and hm.user_id = auth.uid() and hm.role = 'treasurer'
    )
  );

-- Payments: members create their own payments; treasurer confirms
create policy "read household payments" on public.payments
  for select to authenticated using (household_id in (select public.my_household_ids()));
create policy "member creates own payment" on public.payments
  for insert to authenticated with check (payer_id = auth.uid());
create policy "member updates own pending payment" on public.payments
  for update to authenticated using (payer_id = auth.uid());
create policy "treasurer confirms payments" on public.payments
  for update to authenticated using (
    household_id in (select public.my_household_ids())
    and exists (
      select 1 from public.household_members hm
      where hm.household_id = payments.household_id
        and hm.user_id = auth.uid() and hm.role = 'treasurer'
    )
  );

-- Allocations follow their payment
create policy "read household allocations" on public.payment_allocations
  for select to authenticated using (
    payment_id in (select id from public.payments where household_id in (select public.my_household_ids()))
  );
create policy "insert allocations for own payment" on public.payment_allocations
  for insert to authenticated with check (
    exists (select 1 from public.payments p where p.id = payment_id and p.payer_id = auth.uid())
  );

-- Notifications: each user manages their own
create policy "own notifications" on public.notifications
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Settings: treasurer only
create policy "read household settings" on public.household_settings
  for select to authenticated using (household_id in (select public.my_household_ids()));
create policy "treasurer manages settings" on public.household_settings
  for all to authenticated using (
    household_id in (select public.my_household_ids())
    and exists (
      select 1 from public.household_members hm
      where hm.household_id = household_settings.household_id
        and hm.user_id = auth.uid() and hm.role = 'treasurer'
    )
  );

-- ============================================================
-- GRANTS (fix "permission denied" errors — Supabase defaults
-- can be missing when tables are created via SQL editor)
-- ============================================================
grant usage on schema public to anon, authenticated;
grant all on all tables in schema public to anon, authenticated;
grant all on all sequences in schema public to anon, authenticated;
grant all on all functions in schema public to anon, authenticated;

-- ============================================================
-- REALTIME (live updates for dashboards)
-- ============================================================
alter publication supabase_realtime add table public.bills;
alter publication supabase_realtime add table public.bill_splits;
alter publication supabase_realtime add table public.payments;
alter publication supabase_realtime add table public.notifications;
