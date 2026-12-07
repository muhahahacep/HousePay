-- ============================================================
-- HousePay DEMO SEED v2 — "Rumah Sewa Harmoni" (Nilai, Negeri Sembilan)
-- 6 users (1 treasurer + 5 members), Dec 2026 current bills,
-- July–November 2026 historical bills (fully paid), December payment
-- scenarios, notifications. Isolated from real households; idempotent.
--
-- HOW TO RUN (manual, by the Supabase project owner):
--   STEP 1: Supabase Dashboard -> Authentication -> Users -> "Add user"
--     Create 6 users with these emails and STRONG passwords of your choice
--     (record them in a PRIVATE credentials file — never commit them):
--       hakim@housepay.example    (Ahmad Hakim   — Treasurer)
--       danish@housepay.example   (Muhammad Danish — Member)
--       adam@housepay.example     (Adam Irfan    — Member)
--       aiman@housepay.example    (Aiman Faris   — Member)
--       haziq@housepay.example    (Haziq Amir    — Member)
--       luqman@housepay.example   (Luqman Hakimi — Member)
--     NOTE: .example domains are not deliverable — set email confirmation
--     OFF for these (Authentication -> Providers -> Email) or use team-
--     controlled test addresses instead.
--   STEP 2: Copy each user's UUID from the Users table.
--   STEP 3: SQL Editor -> paste this file, REPLACE all UUID placeholders
--     below, then Run. Re-running is safe (idempotent upserts).
--
-- SAFETY: Only touches the demo household + its records. Existing real
-- households, users, bills and payments are untouched. RLS stays enabled.
-- ============================================================

-- REPLACE these 6 UUIDs with the ones from Authentication -> Users:
--   treasurer_id = 'REPLACE-HAKIM-UUID'
--   member ids   = 'REPLACE-DANISH-UUID', 'REPLACE-ADAM-UUID',
--                  'REPLACE-AIMAN-UUID', 'REPLACE-HAZIQ-UUID', 'REPLACE-LUQMAN-UUID'

-- ------------------------------------------------------------
-- 1. PROFILES (upsert — names must match the auth users)
-- ------------------------------------------------------------
insert into public.profiles (id, full_name, email) values
  ('REPLACE-HAKIM-UUID',   'Ahmad Hakim',     'hakim@housepay.example'),
  ('REPLACE-DANISH-UUID',  'Muhammad Danish', 'danish@housepay.example'),
  ('REPLACE-ADAM-UUID',    'Adam Irfan',      'adam@housepay.example'),
  ('REPLACE-AIMAN-UUID',   'Aiman Faris',     'aiman@housepay.example'),
  ('REPLACE-HAZIQ-UUID',   'Haziq Amir',      'haziq@housepay.example'),
  ('REPLACE-LUQMAN-UUID',  'Luqman Hakimi',   'luqman@housepay.example')
on conflict (id) do update set full_name = excluded.full_name, email = excluded.email;

-- ------------------------------------------------------------
-- 2. DEMO HOUSEHOLD (skipped if invite code already exists)
-- ------------------------------------------------------------
insert into public.households (id, name, address, invite_code, created_by)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
       'Rumah Sewa Harmoni',
       'Jalan Harmoni 8, 71800 Nilai, Negeri Sembilan (DEMO)',
       'HP-DEMO2',
       'REPLACE-HAKIM-UUID'
where not exists (select 1 from public.households where invite_code = 'HP-DEMO2');

-- ------------------------------------------------------------
-- 3. MEMBERSHIP (1 treasurer + 5 residents)
-- ------------------------------------------------------------
insert into public.household_members (household_id, user_id, role, monthly_commitment)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'REPLACE-HAKIM-UUID',   'treasurer', 240.00),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'REPLACE-DANISH-UUID',  'resident',  240.00),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'REPLACE-ADAM-UUID',    'resident',  240.00),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'REPLACE-AIMAN-UUID',   'resident',  240.00),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'REPLACE-HAZIQ-UUID',   'resident',  240.00),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'REPLACE-LUQMAN-UUID',  'resident',  240.00)
on conflict (household_id, user_id) do nothing;

-- ------------------------------------------------------------
-- 4. HISTORICAL BILLS July–November 2026 (fully paid by everyone)
--    per-person share: rent 200, elec varies, water varies
-- ------------------------------------------------------------
-- (bill ids: bbbb...01NN where NN=month index; splits paid in full)
insert into public.bills (id, household_id, created_by, name, category, amount, billing_month, due_date, status, source)
values
  ('bbbbbbbb-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','July House Rent','House Rent',1200.00,'2026-07-01','2026-07-05','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','TNB Electricity (Jul)','Electricity',145.00,'2026-07-01','2026-07-20','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','Air Selangor Water (Jul)','Water',45.00,'2026-07-01','2026-07-24','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000011','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','August House Rent','House Rent',1200.00,'2026-08-01','2026-08-05','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000012','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','TNB Electricity (Aug)','Electricity',165.00,'2026-08-01','2026-08-20','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000013','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','Air Selangor Water (Aug)','Water',50.00,'2026-08-01','2026-08-24','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000021','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','September House Rent','House Rent',1200.00,'2026-09-01','2026-09-05','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000022','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','TNB Electricity (Sep)','Electricity',155.00,'2026-09-01','2026-09-20','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000023','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','Air Selangor Water (Sep)','Water',55.00,'2026-09-01','2026-09-24','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000031','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','October House Rent','House Rent',1200.00,'2026-10-01','2026-10-05','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000032','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','TNB Electricity (Oct)','Electricity',195.00,'2026-10-01','2026-10-20','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000033','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','Air Selangor Water (Oct)','Water',60.00,'2026-10-01','2026-10-24','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000041','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','November House Rent','House Rent',1200.00,'2026-11-01','2026-11-05','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000042','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','TNB Electricity (Nov)','Electricity',170.00,'2026-11-01','2026-11-20','paid','manual'),
  ('bbbbbbbb-0000-0000-0000-000000000043','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','Air Selangor Water (Nov)','Water',55.00,'2026-11-01','2026-11-24','paid','manual')
on conflict (id) do nothing;

-- Historical splits: every member paid their full share each month.
-- Insert via a generated set (rent 200 each; elec/water = total/6 rounded,
-- last member absorbs remainder — same rule the app uses).
-- Implemented as a DO block for accuracy:
do $$
declare
  m record;
  b record;
  n int := 6;
  share numeric(12,2);
  last_share numeric(12,2);
  idx int;
  members uuid[] := array[
    'REPLACE-HAKIM-UUID','REPLACE-DANISH-UUID','REPLACE-ADAM-UUID',
    'REPLACE-AIMAN-UUID','REPLACE-HAZIQ-UUID','REPLACE-LUQMAN-UUID'];
begin
  for b in select id, amount from public.bills
           where household_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
             and billing_month < '2026-12-01' and id like 'bbbbbbbb-%'
  loop
    share := round((b.amount / n)::numeric, 2);
    last_share := round((b.amount - share * (n - 1))::numeric, 2);
    for idx in 1..n loop
      insert into public.bill_splits (bill_id, user_id, original_amount, paid_amount)
      values (b.id, members[idx],
              case when idx = n then last_share else share end,
              case when idx = n then last_share else share end)
      on conflict (bill_id, user_id) do nothing;
    end loop;
  end loop;
end $$;

-- Historical payments: one full FPX payment per member per month (paid).
do $$
declare
  m record; b record; idx int; total numeric(12,2);
  members uuid[] := array[
    'REPLACE-HAKIM-UUID','REPLACE-DANISH-UUID','REPLACE-ADAM-UUID',
    'REPLACE-AIMAN-UUID','REPLACE-HAZIQ-UUID','REPLACE-LUQMAN-UUID'];
  months text[] := array['07','08','09','10','11'];
  pay_id uuid;
begin
  for idx in 1..6 loop
    for mi in 1..5 loop
      total := (select sum(s.original_amount) from public.bill_splits s
                join public.bills b on b.id = s.bill_id
                where s.user_id = members[idx]
                  and to_char(b.billing_month,'MM') = months[mi]
                  and b.household_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
      if total is null then continue; end if;
      pay_id := gen_random_uuid();
      insert into public.payments (id, household_id, payer_id, reference, amount, type, source, status,
                                   transaction_date, confirmed_amount, confirmed_by, confirmed_at, created_at)
      values (pay_id, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', members[idx],
              'FPX-H' || mi || idx, total, 'full', 'fpx', 'paid',
              ('2026-' || months[mi] || '-03'), total, 'REPLACE-HAKIM-UUID',
              ('2026-' || months[mi] || '-03')::timestamptz, ('2026-' || months[mi] || '-03')::timestamptz)
      on conflict (reference) do nothing;
      -- allocations: all of this member's splits for that month
      insert into public.payment_allocations (payment_id, bill_split_id, allocated_amount)
      select pay_id, s.id, s.original_amount
      from public.bill_splits s join public.bills b on b.id = s.bill_id
      where s.user_id = members[idx]
        and to_char(b.billing_month,'MM') = months[mi]
        and b.household_id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
      on conflict (payment_id, bill_split_id) do nothing;
    end loop;
  end loop;
end $$;

-- ------------------------------------------------------------
-- 5. DECEMBER 2026 BILLS (current month)
--    Rent 1200 (200 each), Elec 180 (30 each), Water 60 (10 each)
-- ------------------------------------------------------------
insert into public.bills (id, household_id, created_by, name, category, amount, billing_month, due_date, status, source)
values
  ('cccccccc-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','December House Rent','House Rent',1200.00,'2026-12-01','2026-12-05','collecting','manual'),
  ('cccccccc-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','TNB Electricity (Dec)','Electricity',180.00,'2026-12-01','2026-12-20','collecting','manual'),
  ('cccccccc-0000-0000-0000-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','Air Selangor Water (Dec)','Water',60.00,'2026-12-01','2026-12-24','collecting','manual')
on conflict (id) do nothing;

-- December splits: full RM240 commitment per person, with the payment
-- scenarios applied as paid_amount (see scenario table in comments below).
-- Hakim 240/240, Danish 240/240, Adam 100/240, Aiman 0/240, Haziq 0/240, Luqman 120/240
do $$
declare
  idx int;
  members uuid[] := array[
    'REPLACE-HAKIM-UUID','REPLACE-DANISH-UUID','REPLACE-ADAM-UUID',
    'REPLACE-AIMAN-UUID','REPLACE-HAZIQ-UUID','REPLACE-LUQMAN-UUID'];
  dec_paid numeric[] := array[240.00, 240.00, 100.00, 0.00, 0.00, 120.00];
  share numeric(12,2);
  last_share numeric(12,2);
begin
  -- per bill: rent 200/elec 30/water 10 (exact for 6 people)
  for idx in 1..6 loop
    -- rent split
    insert into public.bill_splits (bill_id, user_id, original_amount, paid_amount)
    values ('cccccccc-0000-0000-0000-000000000001', members[idx], 200.00,
            least(200.00, dec_paid[idx]))
    on conflict (bill_id, user_id) do update set paid_amount = excluded.paid_amount;
    -- elec split (remaining paid budget: max(0, paid - 200) applied to elec up to 30)
    insert into public.bill_splits (bill_id, user_id, original_amount, paid_amount)
    values ('cccccccc-0000-0000-0000-000000000002', members[idx], 30.00,
            least(30.00, greatest(0, dec_paid[idx] - 200.00)))
    on conflict (bill_id, user_id) do update set paid_amount = excluded.paid_amount;
    -- water split
    insert into public.bill_splits (bill_id, user_id, original_amount, paid_amount)
    values ('cccccccc-0000-0000-0000-000000000003', members[idx], 10.00,
            least(10.00, greatest(0, dec_paid[idx] - 230.00)))
    on conflict (bill_id, user_id) do update set paid_amount = excluded.paid_amount;
  end loop;
end $$;

-- ------------------------------------------------------------
-- 6. DECEMBER PAYMENTS (scenario records, real DB values)
--    Hakim FPX 240 full/paid · Danish FPX 240 full/paid
--    Adam receipt 100 partial/paid · Luqman receipt 120 partial/paid
--    Haziq receipt 80 pending_verification (NOT applied)
-- ------------------------------------------------------------
insert into public.payments (id, household_id, payer_id, reference, amount, type, source, status, transaction_date, confirmed_amount, confirmed_by, confirmed_at)
values
  ('dddddddd-0000-0000-0000-000000000001','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAKIM-UUID','FPX-D001',240.00,'full','fpx','paid','2026-12-02',240.00,'REPLACE-HAKIM-UUID',now()),
  ('dddddddd-0000-0000-0000-000000000002','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-DANISH-UUID','FPX-D002',240.00,'full','fpx','paid','2026-12-02',240.00,'REPLACE-HAKIM-UUID',now()),
  ('dddddddd-0000-0000-0000-000000000003','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-ADAM-UUID','RCP-D003',100.00,'partial','receipt','partially_paid','2026-12-03',100.00,'REPLACE-HAKIM-UUID',now()),
  ('dddddddd-0000-0000-0000-000000000004','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-LUQMAN-UUID','RCP-D004',120.00,'partial','receipt','partially_paid','2026-12-03',120.00,'REPLACE-HAKIM-UUID',now()),
  ('dddddddd-0000-0000-0000-000000000005','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','REPLACE-HAZIQ-UUID','RCP-D005',80.00,'partial','receipt','pending_verification','2026-12-06',null,null,null)
on conflict (id) do nothing;

-- December allocations (split ids resolved dynamically; Haziq's pending payment
-- gets allocations too — they simply won't apply until confirmed)
do $$
declare
  members uuid[] := array[
    'REPLACE-HAKIM-UUID','REPLACE-DANISH-UUID','REPLACE-ADAM-UUID',
    'REPLACE-AIMAN-UUID','REPLACE-HAZIQ-UUID','REPLACE-LUQMAN-UUID'];
  idx int; bills uuid[] := array[
    'cccccccc-0000-0000-0000-000000000001',
    'cccccccc-0000-0000-0000-000000000002',
    'cccccccc-0000-0000-0000-000000000003'];
  bi int; split_id uuid; alloc numeric(12,2);
  amounts numeric[][] := array[
    array[200.00,30.00,10.00],   -- Hakim
    array[200.00,30.00,10.00],   -- Danish
    array[100.00,0.00,0.00],     -- Adam
    array[0.00,0.00,0.00],       -- Aiman (unpaid)
    array[80.00,0.00,0.00],      -- Haziq (pending)
    array[120.00,0.00,0.00]];    -- Luqman
  payments uuid[] := array[
    'dddddddd-0000-0000-0000-000000000001','dddddddd-0000-0000-0000-000000000002',
    'dddddddd-0000-0000-0000-000000000003',null,
    'dddddddd-0000-0000-0000-000000000005',
    'dddddddd-0000-0000-0000-000000000004'];
begin
  for idx in 1..6 loop
    if payments[idx] is null then continue; end if;
    for bi in 1..3 loop
      if amounts[idx][bi] <= 0 then continue; end if;
      select id into split_id from public.bill_splits
        where bill_id = bills[bi] and user_id = members[idx] limit 1;
      insert into public.payment_allocations (payment_id, bill_split_id, allocated_amount)
      values (payments[idx], split_id, amounts[idx][bi])
      on conflict (payment_id, bill_split_id) do nothing;
    end loop;
  end loop;
end $$;

-- ------------------------------------------------------------
-- 7. NOTIFICATIONS (mix of read/unread, real amounts)
-- ------------------------------------------------------------
insert into public.notifications (user_id, household_id, type, title, message, is_read, created_at)
values
  ('REPLACE-HAKIM-UUID','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','payment_pending','Receipt submitted for review','A receipt of RM 80.00 from Haziq Amir is awaiting Treasurer confirmation.',false, now() - interval '4 hours'),
  ('REPLACE-HAKIM-UUID','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','payment_confirmed','Payment confirmed','Adam Irfan''s payment of RM 100.00 has been confirmed. RM 140.00 remains outstanding.',true, now() - interval '1 day'),
  ('REPLACE-HAZIQ-UUID','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','bill_published','New monthly bill published','December household bills (RM 1,440.00 total) have been split across 6 members.',false, now() - interval '6 days'),
  ('REPLACE-DANISH-UUID','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','payment_confirmed','Payment confirmed','Your payment of RM 240.00 has been confirmed. All December bills are fully paid.',false, now() - interval '2 days')
on conflict do nothing;

-- ============================================================
-- VERIFY (run after seeding). Expected December totals:
--   Billed 1440 · Confirmed 700 · Outstanding 740 · Pending 80 · Rate 48.61%
--   Hakim 0/240 · Danish 0/240 · Adam 140 · Aiman 240 · Haziq 240 · Luqman 120
-- ============================================================
select p.full_name,
       sum(s.original_amount) as commitment,
       sum(s.paid_amount) as paid,
       sum(s.original_amount - s.paid_amount) as outstanding
from public.bill_splits s
join public.profiles p on p.id = s.user_id
join public.bills b on b.id = s.bill_id
where b.household_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'
  and b.billing_month >= '2026-12-01'
group by p.full_name order by p.full_name;
