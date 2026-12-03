import { supabase } from './supabase';
import type { DbSplit } from './bills';

const rm = (n: number) => Math.round(n * 100) / 100;

export type DbPayment = {
  id: string;
  reference: string;
  amount: number;
  type: 'full' | 'partial';
  source: 'fpx' | 'receipt';
  status: 'pending_verification' | 'paid' | 'partially_paid' | 'rejected' | 'manual_review';
  payer_id: string;
  bank_name: string | null;
  created_at: string;
  confirmed_amount: number | null;
  payer: { full_name: string } | null;
};

export type AllocationInput = { bill_split_id: string; allocated_amount: number };

/**
 * Create a payment in `pending_verification` state, with its allocations.
 * The allocations are validated against outstanding balances client-side
 * and enforced again at confirm-time server-side.
 */
export async function createPendingPayment(
  householdId: string,
  input: {
    amount: number;
    source: 'fpx' | 'receipt';
    type: 'full' | 'partial';
    bankName?: string;
    allocations: AllocationInput[];
  },
): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not logged in');

  const prefix = input.source === 'fpx' ? 'FPX' : 'RCP';
  const reference = `${prefix}-${Date.now().toString().slice(-8)}`;

  // Client-generated id (RLS-safe insert pattern).
  const paymentId = crypto.randomUUID();
  const { error } = await supabase.from('payments').insert({
    id: paymentId,
    household_id: householdId,
    payer_id: user.id,
    reference,
    amount: input.amount,
    type: input.type,
    source: input.source,
    status: 'pending_verification',
    bank_name: input.bankName ?? null,
  });
  if (error) throw error;

  const rows = input.allocations.filter(a => a.allocated_amount > 0)
    .map(a => ({ payment_id: paymentId, bill_split_id: a.bill_split_id, allocated_amount: a.allocated_amount }));
  if (rows.length) {
    const { error: aErr } = await supabase.from('payment_allocations').insert(rows);
    if (aErr) throw aErr;
  }
  return reference;
}

/** All payments of the household, newest first, with payer names. */
export async function fetchPayments(householdId: string): Promise<DbPayment[]> {
  const base = () => supabase
    .from('payments')
    .select('id, reference, amount, type, source, status, payer_id, bank_name, created_at, confirmed_amount')
    .eq('household_id', householdId)
    .order('created_at', { ascending: false });

  // Try with the payer-name join first; fall back to a plain select if the
  // embedded-resource name isn't resolvable (schema/constraint differences).
  const withName = await supabase
    .from('payments')
    .select('id, reference, amount, type, source, status, payer_id, bank_name, created_at, confirmed_amount, payer:profiles(full_name)')
    .eq('household_id', householdId)
    .order('created_at', { ascending: false });
  if (!withName.error) {
    return (withName.data ?? []).map(p => ({
      ...p,
      payer: (p as unknown as { payer?: { full_name: string } }).payer ?? null,
    })) as DbPayment[];
  }
  console.warn('payments join failed, falling back:', withName.error.message);
  const { data, error } = await base();
  if (error) throw error;
  return (data ?? []) as DbPayment[];
}

/**
 * Treasurer confirms the ACTUAL amount received for a pending payment.
 * Applies money to the payer's bill splits, capped by each split's
 * outstanding balance and the confirmed total (no over-payment possible).
 * Marks the payment paid/partially_paid. Returns total applied.
 */
export async function confirmPayment(
  paymentId: string,
  actualAmount: number,
): Promise<number> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not logged in');

  const { data: payment, error: pErr } = await supabase
    .from('payments').select('id, payer_id, status, household_id').eq('id', paymentId).maybeSingle();
  if (pErr) throw pErr;
  if (!payment) throw new Error('Payment not found');
  if (payment.status !== 'pending_verification') throw new Error('Payment already processed');

  const { data: allocations, error: aErr } = await supabase
    .from('payment_allocations')
    .select('id, bill_split_id, allocated_amount')
    .eq('payment_id', paymentId);
  if (aErr) throw aErr;

  // Fetch payer's splits for this household; apply oldest-bill-first using ids order stability.
  const splitIds = (allocations ?? []).map(a => a.bill_split_id);
  const { data: splits, error: sErr } = await supabase
    .from('bill_splits')
    .select('id, original_amount, paid_amount')
    .in('id', splitIds.length ? splitIds : ['00000000-0000-0000-0000-000000000000']);
  if (sErr) throw sErr;

  let available = rm(Math.max(0, actualAmount));
  const updates: { id: string; paid_amount: number }[] = [];
  for (const alloc of allocations ?? []) {
    if (available <= 0) break;
    const split = splits?.find(s => s.id === alloc.bill_split_id);
    if (!split) continue;
    const balance = rm(Math.max(0, Number(split.original_amount) - Number(split.paid_amount)));
    const applied = rm(Math.min(Number(alloc.allocated_amount), balance, available));
    if (applied <= 0) continue;
    updates.push({ id: split.id, paid_amount: rm(Math.min(Number(split.original_amount), Number(split.paid_amount) + applied)) });
    available = rm(available - applied);
  }

  // Apply split updates (trigger updates bills.status automatically).
  for (const u of updates) {
    const { error: uErr } = await supabase.from('bill_splits').update({ paid_amount: u.paid_amount }).eq('id', u.id);
    if (uErr) throw uErr;
  }

  const applied = rm(Math.max(0, actualAmount - available));
  const newStatus: 'paid' | 'partially_paid' = applied < Math.max(0, actualAmount) ? 'partially_paid' : 'paid';
  if (applied <= 0) {
    // Nothing applied — flag for manual review instead of silently failing.
    const { error: stErr } = await supabase.from('payments').update({
      status: 'manual_review', confirmed_amount: actualAmount, confirmed_by: user.id, confirmed_at: new Date().toISOString(),
    }).eq('id', paymentId);
    if (stErr) throw stErr;
    return 0;
  }

  const { error: finErr } = await supabase.from('payments').update({
    status: newStatus,
    confirmed_amount: actualAmount,
    confirmed_by: user.id,
    confirmed_at: new Date().toISOString(),
  }).eq('id', paymentId);
  if (finErr) throw finErr;

  return applied;
}
