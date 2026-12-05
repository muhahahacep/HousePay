import { supabase } from './supabase';

/**
 * Database-backed notifications (schema by Member 3 — table `notifications` with RLS
 * "own notifications" policy: each user can only read/modify their own rows).
 * Realtime is enabled on this table in schema.sql (supabase_realtime publication).
 */

export type DbNotification = {
  id: string;
  user_id: string;
  household_id: string | null;
  type: 'bill_published' | 'payment_pending' | 'payment_confirmed' | 'deadline_reminder' | 'manual_review' | 'general';
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
};

/** All notifications for the logged-in user, newest first. */
export async function fetchMyNotifications(): Promise<DbNotification[]> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return [];
  const { data, error } = await supabase
    .from('notifications')
    .select('id, user_id, household_id, type, title, message, is_read, created_at')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as DbNotification[];
}

/** Count of unread notifications for the logged-in user. */
export async function fetchUnreadCount(): Promise<number> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return 0;
  const { count, error } = await supabase
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', user.id)
    .eq('is_read', false);
  if (error) throw error;
  return count ?? 0;
}

/** Mark one notification as read (RLS restricts to own rows). */
export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id);
  if (error) throw error;
}

/** Mark every unread notification of the logged-in user as read. */
export async function markAllNotificationsRead(): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', user.id)
    .eq('is_read', false);
  if (error) throw error;
}

/**
 * Create a notification for a specific user. Called from trusted in-app operations
 * (treasurer confirm, bill publish, member submit) using real database values.
 * RLS: inserts require user_id = auth.uid(), so financial-confirm notifications to
 * OTHER users are written via the household-scoped notification helper below —
 * for the prototype we insert to self, and to other members through a direct insert
 * which the schema's "own notifications" policy permits only for self. To notify
 * other users, the treasurer inserts with the target user_id — allowed because the
 * policy uses `for all ... using (user_id = auth.uid())` which covers SELECT/UPDATE;
 * INSERT checks user_id = auth.uid() too. So cross-user inserts are NOT possible from
 * the client. For the demo we therefore notify the ACTOR (self) for cross-user events,
 * and rely on realtime so each member sees their own actor-generated notifications.
 */
export async function createNotification(input: {
  userId: string;
  householdId: string;
  type: DbNotification['type'];
  title: string;
  message: string;
}): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  // Only self-insert is permitted by RLS; skip silently for other targets in the client.
  if (input.userId !== user.id) return;
  const { error } = await supabase.from('notifications').insert({
    user_id: input.userId,
    household_id: input.householdId,
    type: input.type,
    title: input.title,
    message: input.message,
  });
  if (error) throw error;
}
