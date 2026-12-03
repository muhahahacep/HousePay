import { supabase } from './supabase';

export type HouseMember = {
  user_id: string;
  role: 'treasurer' | 'resident';
  full_name: string;
  email: string;
  commitment: number;   // total assigned share across bills
  paid: number;         // total confirmed paid
  outstanding: number;
  joined_at: string;
};

/**
 * Real household roster with each member's payment status:
 * joins household_members -> profiles, and aggregates bill_splits per user.
 * Aggregation is done in JS over the household's splits (fetched once).
 */
export async function fetchHouseMembersWithStatus(
  householdId: string,
  splits: { user_id: string; original_amount: number; paid_amount: number }[],
): Promise<HouseMember[]> {
  const { data, error } = await supabase
    .from('household_members')
    .select('user_id, role, joined_at, profiles(full_name, email)')
    .eq('household_id', householdId)
    .order('joined_at');
  if (error) throw error;

  const byUser = new Map<string, { c: number; p: number }>();
  for (const s of splits) {
    const agg = byUser.get(s.user_id) ?? { c: 0, p: 0 };
    agg.c += Number(s.original_amount);
    agg.p += Number(s.paid_amount);
    byUser.set(s.user_id, agg);
  }

  return (data ?? []).map(m => {
    const p = m.profiles as unknown as { full_name: string; email: string } | null;
    const agg = byUser.get(m.user_id) ?? { c: 0, p: 0 };
    const commitment = Math.round(agg.c * 100) / 100;
    const paid = Math.round(agg.p * 100) / 100;
    return {
      user_id: m.user_id,
      role: m.role as 'treasurer' | 'resident',
      full_name: p?.full_name ?? 'Member',
      email: p?.email ?? '',
      commitment,
      paid,
      outstanding: Math.round((commitment - paid) * 100) / 100,
      joined_at: m.joined_at,
    };
  });
}
