import { supabase } from './supabase';
import type { MyMembership } from './supabase';

export type DbBill = {
  id: string;
  name: string;
  category: string;
  amount: number;
  billing_month: string;
  due_date: string;
  status: 'pending' | 'collecting' | 'paid';
};

export type DbSplit = {
  id: string;
  bill_id: string;
  user_id: string;
  original_amount: number;
  paid_amount: number;
  profiles: { full_name: string } | null;
};

const rm = (n: number) => Math.round(n * 100) / 100;

/** All bills of the household, newest first. */
export async function fetchBills(householdId: string): Promise<DbBill[]> {
  const { data, error } = await supabase
    .from('bills')
    .select('id, name, category, amount, billing_month, due_date, status')
    .eq('household_id', householdId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as DbBill[];
}

/** All splits of a household's bills, with member names. */
export async function fetchSplits(householdId: string): Promise<DbSplit[]> {
  const { data: bills } = await supabase
    .from('bills').select('id').eq('household_id', householdId);
  const ids = (bills ?? []).map(b => b.id);
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from('bill_splits')
    .select('id, bill_id, user_id, original_amount, paid_amount, profiles(full_name)')
    .in('bill_id', ids);
  if (error) throw error;
  return (data ?? []) as unknown as DbSplit[];
}

/** The logged-in member's own splits across the household's bills. */
export async function fetchMySplits(householdId: string): Promise<DbSplit[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data: bills } = await supabase
    .from('bills').select('id').eq('household_id', householdId);
  const ids = (bills ?? []).map(b => b.id);
  if (ids.length === 0) return [];
  const { data, error } = await supabase
    .from('bill_splits')
    .select('id, bill_id, user_id, original_amount, paid_amount')
    .in('bill_id', ids)
    .eq('user_id', user.id);
  if (error) throw error;
  return (data ?? []) as unknown as DbSplit[];
}

/**
 * Create a bill and split it across every household member.
 * Equal split only for now (custom split is a later phase).
 * The bill status trigger keeps `bills.status` in sync automatically.
 */
export async function createBillWithSplit(
  householdId: string,
  input: { name: string; category: string; amount: number; billingMonth: string; dueDate: string },
  participantIds?: string[],
): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not logged in');

  // Participants: explicit selection from the Add Bill modal, or the whole roster.
  let members: { user_id: string }[];
  if (participantIds && participantIds.length > 0) {
    // Only members actually in this household may participate (RLS + explicit check).
    const { data: roster, error: rErr } = await supabase
      .from('household_members')
      .select('user_id')
      .eq('household_id', householdId);
    if (rErr) throw rErr;
    const rosterIds = new Set((roster ?? []).map(m => m.user_id));
    members = participantIds.filter(id => rosterIds.has(id)).map(id => ({ user_id: id }));
  } else {
    const { data: roster, error: mErr } = await supabase
      .from('household_members')
      .select('user_id')
      .eq('household_id', householdId);
    if (mErr) throw mErr;
    members = roster ?? [];
  }
  if (members.length === 0) throw new Error('No participating members selected');

  // Sen-safe equal split: last participant absorbs the rounding remainder so the
  // parts always sum exactly to the bill total (e.g. RM100 / 3 = 33.34 + 33.33 + 33.33).
  const share = rm(input.amount / members.length);
  const shares = members.map((m, i) => ({
    user_id: m.user_id,
    original_amount: i === members.length - 1 ? rm(input.amount - share * (members.length - 1)) : share,
  }));

  // Client-generated id: same RLS-safe insert pattern as households.
  const billId = crypto.randomUUID();
  const { error: bErr } = await supabase
    .from('bills')
    .insert({
      id: billId,
      household_id: householdId,
      created_by: user.id,
      name: input.name,
      category: input.category,
      amount: input.amount,
      billing_month: input.billingMonth,
      due_date: input.dueDate,
      source: 'manual',
    });
  if (bErr) throw bErr;

  const { error: sErr } = await supabase
    .from('bill_splits')
    .insert(shares.map(s => ({ ...s, bill_id: billId })));
  if (sErr) throw sErr;
}

export function deleteBill(billId: string) {
  return supabase.from('bills').delete().eq('id', billId);
}

/**
 * Ensure every current household member has a split for this bill.
 * Used to backfill members who joined after the bill was created:
 * the bill total is re-divided equally across ALL current members and
 * each member's original_amount is updated to the new equal share.
 * (paid_amount is kept proportional so progress is not lost.)
 */
export async function resplitBillEqually(billId: string): Promise<void> {
  const { data: bill, error: bErr } = await supabase
    .from('bills').select('id, household_id, amount').eq('id', billId).maybeSingle();
  if (bErr) throw bErr;
  if (!bill) throw new Error('Bill not found');

  // Safety: never rescale splits while a payment referencing this bill is still
  // pending verification — the treasurer's confirm would apply amounts computed
  // against the old shares. Defer until that payment is processed.
  const { data: pending, error: pErr } = await supabase
    .from('payments')
    .select('id, status, payment_allocations!inner(bill_split_id)')
    .eq('household_id', bill.household_id)
    .eq('status', 'pending_verification')
    .eq('payment_allocations.bill_split_id', (await supabase.from('bill_splits').select('id').eq('bill_id', billId)).data?.map(s => s.id) ?? ['00000000-0000-0000-0000-000000000000'])
    .limit(1);
  if (pErr) throw pErr;
  if (pending && pending.length > 0) throw new Error('RESPLIT_DEFERRED_PENDING');

  const { data: members, error: mErr } = await supabase
    .from('household_members').select('user_id').eq('household_id', bill.household_id);
  if (mErr) throw mErr;
  if (!members || members.length === 0) throw new Error('No members in household');

  const total = Number(bill.amount);
  const n = members.length;
  const share = rm(total / n);
  const shares = members.map((m, i) => ({
    user_id: m.user_id,
    original_amount: i === n - 1 ? rm(total - share * (n - 1)) : share,
  }));

  // upsert: update existing splits' original_amount, insert missing ones
  for (const s of shares) {
    const { data: existing } = await supabase
      .from('bill_splits').select('id, paid_amount, original_amount')
      .eq('bill_id', billId).eq('user_id', s.user_id).maybeSingle();
    if (existing) {
      // scale paid_amount to the same proportion of the new original
      const oldOrig = Number(existing.original_amount) || 1;
      const newPaid = rm(Number(existing.paid_amount) * (s.original_amount / oldOrig));
      await supabase.from('bill_splits').update({ original_amount: s.original_amount, paid_amount: newPaid }).eq('id', existing.id);
    } else {
      await supabase.from('bill_splits').insert({ bill_id: billId, user_id: s.user_id, original_amount: s.original_amount, paid_amount: 0 });
    }
  }
}
