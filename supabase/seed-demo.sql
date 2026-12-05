-- ============================================================
-- HousePay DEMO SEED — "HousePay Demo House"
-- ============================================================
-- PURPOSE: Create an isolated demo household with 4 users, realistic
-- bills, payment scenarios and notifications for hackathon judges.
--
-- HOW TO RUN (manual, by the Supabase project owner):
--   1. Supabase Dashboard -> Authentication -> Users -> "Add user"
--      Create 4 users (email + password). Copy each generated UUID.
--   2. Supabase Dashboard -> SQL Editor -> New query -> paste this file,
--      REPLACE THE 4 UUID PLACEHOLDERS BELOW, then Run.
--   3. Re-running is safe: the household lookup by name prevents duplicates.
--
-- SAFETY: Only creates the demo household + its own records. Existing
-- real households are untouched. No service-role keys used in the app.
-- ============================================================

-- REPLACE with the 4 UUIDs from Authentication -> Users:
-- \set treasurer_id 'REPLACE-TREASURER-UUID'
-- \set member1_id   'REPLACE-MEMBER1-UUID'
-- \set member2_id   'REPLACE-MEMBER2-UUID'
-- \set member3_id   'REPLACE-MEMBER3-UUID'

-- ------------------------------------------------------------
-- 1. PROFILES (upsert so names/emails match the auth users)
-- ------------------------------------------------------------
insert into public.profiles (id, full_name, email) values
  ('REPLACE-TREASURER-UUID', 'Sara Demo', 'housepay.treasurer.demo@gmail.com'),
  ('REPLACE-MEMBER1-UUID',   'Aiman Demo', 'housepay.aiman.demo@gmail.com'),
  ('REPLACE-MEMBER2-UUID',   'Nurul Demo', 'housepay.nurul.demo@gmail.com'),
  ('REPLACE-MEMBER3-UUID',   'Wei Jie Demo', 'housepay.weijie.demo@gmail.com')
on conflict (id) do update set full_name = excluded.full_name, email = excluded.email;

-- ------------------------------------------------------------
-- 2. DEMO HOUSEHOLD (skipped if it already exists — idempotent)
-- ------------------------------------------------------------
insert into public.households (id, name, address, invite_code, created_by)
select '11111111-1111-1111-1111-111111111111',
       'HousePay Demo House',
       '88, Jalan Demo, 50603 Kuala Lumpur (DEMO)',
       'HP-DEMO1',
       'REPLACE-TREASURER-UUID'
where not exists (select 1 from public.households where invite_code = 'HP-DEMO1');

-- ------------------------------------------------------------
-- 3. HOUSEHOLD MEMBERS (1 treasurer + 3 residents)
-- ------------------------------------------------------------
insert into public.household_members (household_id, user_id, role, monthly_commitment)
values
  ('11111111-1111-1111-1111-111111111111', 'REPLACE-TREASURER-UUID', 'treasurer', 240.00),
  ('11111111-1111-1111-1111-111111111111', 'REPLACE-MEMBER1-UUID',   'resident',  240.00),
  ('11111111-1111-1111-1111-111111111111', 'REPLACE-MEMBER2-UUID',   'resident',  240.00),
  ('11111111-1111-1111-1111-111111111111', 'REPLACE-MEMBER3-UUID',   'resident',  240.00)
on conflict (household_id, user_id) do nothing;

-- ------------------------------------------------------------
-- 4. BILLS (Dec 2026) — RM960 total, 4 participants
--    House Rent RM800 (200 each), Electricity RM120 (30 each),
--    Water RM40 (10 each). Individual commitment: RM240.
-- ------------------------------------------------------------
insert into public.bills (id, household_id, created_by, name, category, amount, billing_month, due_date, status, source)
values
  ('22222222-2222-2222-2222-222222222201', '11111111-1111-1111-1111-111111111111', 'REPLACE-TREASURER-UUID', 'December House Rent', 'House Rent',  800.00, '2026-12-01', '2026-12-05', 'collecting', 'manual'),
  ('22222222-2222-2222-2222-222222222202', '11111111-1111-1111-1111-111111111111', 'REPLACE-TREASURER-UUID', 'TNB Electricity (Dec)', 'Electricity', 120.00, '2026-12-01', '2026-12-20', 'collecting', 'manual'),
  ('22222222-2222-2222-2222-222222222203', '11111111-1111-1111-1111-111111111111', 'REPLACE-TREASURER-UUID', 'Air Selangor Water (Dec)', 'Water', 40.00, '2026-12-01', '2026-12-24', 'collecting', 'manual')
on conflict (id) do nothing;

-- ------------------------------------------------------------
-- 5. BILL SPLITS (4 participants each; sen-safe: divides exactly)
-- ------------------------------------------------------------
insert into public.bill_splits (bill_id, user_id, original_amount, paid_amount)
values
  -- Rent RM200 each
  ('22222222-2222-2222-2222-222222222201','REPLACE-TREASURER-UUID',200.00,200.00), -- treasurer paid own share
  ('22222222-2222-2222-2222-222222222201','REPLACE-MEMBER1-UUID',200.00,200.00),   -- fully paid
  ('22222222-2222-2222-2222-222222222201','REPLACE-MEMBER2-UUID',200.00,100.00),   -- partial
  ('22222222-2222-2222-2222-222222222201','REPLACE-MEMBER3-UUID',200.00,0.00),     -- unpaid
  -- Electricity RM30 each
  ('22222222-2222-2222-2222-222222222202','REPLACE-TREASURER-UUID',30.00,30.00),
  ('22222222-2222-2222-2222-222222222202','REPLACE-MEMBER1-UUID',30.00,30.00),
  ('22222222-2222-2222-2222-222222222202','REPLACE-MEMBER2-UUID',30.00,30.00),
  ('22222222-2222-2222-2222-222222222202','REPLACE-MEMBER3-UUID',30.00,0.00),
  -- Water RM10 each
  ('22222222-2222-2222-2222-222222222203','REPLACE-TREASURER-UUID',10.00,10.00),
  ('22222222-2222-2222-2222-222222222203','REPLACE-MEMBER1-UUID',10.00,10.00),
  ('22222222-2222-2222-2222-222222222203','REPLACE-MEMBER2-UUID',10.00,0.00),
  ('22222222-2222-2222-2222-222222222203','REPLACE-MEMBER3-UUID',10.00,0.00)
on conflict (bill_id, user_id) do nothing;

-- ------------------------------------------------------------
-- 6. PAYMENTS (one confirmed full, one confirmed partial, one pending)
-- ------------------------------------------------------------
insert into public.payments (id, household_id, payer_id, reference, amount, type, source, status, transaction_date, confirmed_amount, confirmed_by, confirmed_at)
values
  ('33333333-3333-3333-3333-333333333301', '11111111-1111-1111-1111-111111111111', 'REPLACE-MEMBER1-UUID', 'FPX-DEMO0001', 240.00, 'full',    'fpx',     'paid', '2026-12-02', 240.00, 'REPLACE-TREASURER-UUID', now() - interval '2 days'),
  ('33333333-3333-3333-3333-333333333302', '11111111-1111-1111-1111-111111111111', 'REPLACE-MEMBER2-UUID', 'RCP-DEMO0002', 130.00, 'partial', 'receipt', 'partially_paid', '2026-12-03', 130.00, 'REPLACE-TREASURER-UUID', now() - interval '1 day'),
  ('33333333-3333-3333-3333-333333333303', '11111111-1111-1111-1111-111111111111', 'REPLACE-MEMBER3-UUID', 'RCP-DEMO0003', 240.00, 'full',    'receipt', 'pending_verification', '2026-12-04', null, null, null)
on conflict (id) do nothing;

-- Allocations matching the splits above
insert into public.payment_allocations (payment_id, bill_split_id, allocated_amount)
values
  -- Full payment: member1 rent+elec+water full shares
  ('33333333-3333-3333-3333-333333333301', (select id from public.bill_splits where bill_id='22222222-2222-2222-2222-222222222201' and user_id='REPLACE-MEMBER1-UUID'), 200.00),
  ('33333333-3333-3333-3333-333333333301', (select id from public.bill_splits where bill_id='22222222-2222-2222-2222-222222222202' and user_id='REPLACE-MEMBER1-UUID'), 30.00),
  ('33333333-3333-3333-3333-333333333301', (select id from public.bill_splits where bill_id='22222222-2222-2222-2222-222222222203' and user_id='REPLACE-MEMBER1-UUID'), 10.00),
  -- Partial payment: member2 rent RM100 + elec RM30
  ('33333333-3333-3333-3333-333333333302', (select id from public.bill_splits where bill_id='22222222-2222-2222-2222-222222222201' and user_id='REPLACE-MEMBER2-UUID'), 100.00),
  ('33333333-3333-3333-3333-333333333302', (select id from public.bill_splits where bill_id='22222222-2222-2222-2222-222222222202' and user_id='REPLACE-MEMBER2-UUID'), 30.00)
on conflict (payment_id, bill_split_id) do nothing;

-- ------------------------------------------------------------
-- 7. NOTIFICATIONS (mix of read & unread, real values)
-- ------------------------------------------------------------
insert into public.notifications (user_id, household_id, type, title, message, is_read, created_at)
values
  ('REPLACE-TREASURER-UUID','11111111-1111-1111-1111-111111111111','payment_pending','Receipt submitted for review','A receipt of RM 240.00 was uploaded for 3 bill(s) and is awaiting Treasurer confirmation.',false, now() - interval '3 hours'),
  ('REPLACE-TREASURER-UUID','11111111-1111-1111-1111-111111111111','payment_confirmed','Payment confirmed','Payment of RM 130.00 has been confirmed. RM 110.00 remains outstanding for that member.',true,  now() - interval '1 day'),
  ('REPLACE-MEMBER1-UUID','11111111-1111-1111-1111-111111111111','payment_confirmed','Payment confirmed','Your payment of RM 240.00 has been confirmed. All selected bills are fully paid.',false, now() - interval '2 days'),
  ('REPLACE-MEMBER2-UUID','11111111-1111-1111-1111-111111111111','payment_confirmed','Payment confirmed','Your payment of RM 130.00 has been confirmed. Your remaining outstanding balance is RM 110.00.',false, now() - interval '1 day'),
  ('REPLACE-MEMBER3-UUID','11111111-1111-1111-1111-111111111111','bill_published','New monthly bill published','"December House Rent" (RM 800.00) has been split across 4 participant(s).',false, now() - interval '5 days')
on conflict do nothing;

-- ============================================================
-- VERIFY (run after seeding): totals per member should be
--   Treasurer: commitment 240 / paid 240 / outstanding 0
--   Aiman:     240 / 240 / 0      (fully paid)
--   Nurul:     240 / 130 / 110    (partially paid)
--   Wei Jie:   240 / 0   / 240    (unpaid, receipt pending)
-- ============================================================
select p.full_name,
       sum(s.original_amount) as commitment,
       sum(s.paid_amount) as paid,
       sum(s.original_amount - s.paid_amount) as outstanding
from public.bill_splits s
join public.profiles p on p.id = s.user_id
join public.bills b on b.id = s.bill_id
where b.household_id = '11111111-1111-1111-1111-111111111111'
group by p.full_name order by p.full_name;
