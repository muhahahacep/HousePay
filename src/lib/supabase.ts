import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Missing Supabase configuration. Check that .env has VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
  );
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

// ---- Tiny typed helpers used across the app ----

export type Role = 'treasurer' | 'resident';

export type MyMembership = {
  household_id: string;
  role: Role;
  household_name: string;
  invite_code: string;
};

/** The household(s) + role of the logged-in user. */
export async function getMyMembership(): Promise<MyMembership | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('household_members')
    .select('household_id, role, households(name, invite_code)')
    .eq('user_id', user.id)
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const h = data.households as unknown as { name: string; invite_code: string } | null;
  return {
    household_id: data.household_id,
    role: data.role as Role,
    household_name: h?.name ?? 'My household',
    invite_code: h?.invite_code ?? '',
  };
}

/** All members of a household, with their profile info. */
export async function getHouseholdMembers(householdId: string) {
  return supabase
    .from('household_members')
    .select('id, role, monthly_commitment, profiles(id, full_name, email)')
    .eq('household_id', householdId)
    .order('joined_at');
}
