import { supabase } from './supabase';
import type { MyMembership, Role } from './supabase';

export async function signUp(fullName: string, email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });
  if (error) throw error;
  return data;
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOut() {
  await supabase.auth.signOut();
}

async function generateInviteCode(): Promise<string> {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (;;) {
    let code = 'HP-';
    const bytes = crypto.getRandomValues(new Uint8Array(5));
    for (const b of bytes) code += chars[b % chars.length];
    const { data, error } = await supabase
      .from('households')
      .select('id')
      .eq('invite_code', code)
      .maybeSingle();
    if (error) throw error;
    if (!data) return code;
  }
}

/** Create a household; current user becomes its treasurer. */
export async function createHousehold(name: string, address: string): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not logged in');

  const invite_code = await generateInviteCode();
  // Generate the id client-side: RETURNING after an insert is blocked by RLS
  // because the creator is not yet a household_members row when it runs.
  const houseId = crypto.randomUUID();
  const { error: houseErr } = await supabase
    .from('households')
    .insert({ id: houseId, name, address, invite_code, created_by: user.id });
  if (houseErr) throw houseErr;

  const { error: memberErr } = await supabase
    .from('household_members')
    .insert({ household_id: houseId, user_id: user.id, role: 'treasurer' });
  if (memberErr) throw memberErr;

  return invite_code;
}

/** Join an existing household using its invite code; joins as resident. */
export async function joinHousehold(inviteCode: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Not logged in');

  const code = inviteCode.trim().toUpperCase();
  // RLS blocks direct lookup of households the user doesn't belong to yet,
  // so the join flow uses a security-definer RPC that only exposes id + name.
  const { data: house, error } = await supabase
    .rpc('find_household_by_code', { p_code: code })
    .maybeSingle<{ id: string; name: string }>();
  if (error) throw error;
  if (!house) throw new Error('Invalid invitation code. Check with your treasurer.');

  const { error: memberErr } = await supabase
    .from('household_members')
    .insert({ household_id: house.id, user_id: user.id, role: 'resident' });
  // Already a member? That's fine — treat as success.
  if (memberErr && memberErr.code !== '23505') throw memberErr;
}

/** Which household + role the logged-in user has (null if none yet). */
export async function fetchMembership(): Promise<MyMembership | null> {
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

// ---- Password recovery (frontend task — uses existing Supabase Auth) ----

/** Send a password-reset email. Generic errors only — never reveal whether the account exists. */
export async function sendPasswordResetEmail(email: string): Promise<void> {
  const redirectTo = `${window.location.origin}/#reset-password`;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) throw error;
}

/** Called on the reset page after Supabase redirects back with a recovery session. */
export async function updatePassword(newPassword: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

/** The logged-in user's own profile row (full_name, email, avatar_url) or null. */
export async function fetchMyProfile(): Promise<{ id: string; full_name: string; email: string; avatar_url: string | null } | null> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('id, full_name, email, avatar_url')
    .eq('id', user.id)
    .maybeSingle();
  if (error) throw error;
  if (data) return data as { id: string; full_name: string; email: string; avatar_url: string | null };
  // Fallback: derive from auth metadata so the UI never shows another user's name.
  const meta = (user.user_metadata ?? {}) as { full_name?: string };
  return { id: user.id, full_name: meta.full_name ?? '', email: user.email ?? '', avatar_url: null };
}
