import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const env = import.meta.env as Record<string, string | undefined>;

export const SUPABASE_URL =
  env.VITE_KM100_STUDENT_QR_SUPABASE_URL?.trim() ||
  env.VITE_SUPABASE_URL?.trim() ||
  '';

export const SUPABASE_ANON_KEY =
  env.VITE_KM100_STUDENT_QR_SUPABASE_ANON_KEY?.trim() ||
  env.VITE_SUPABASE_ANON_KEY?.trim() ||
  '';

export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        storageKey: 'km100-student-qr:auth',
      },
    });
  }
  return client;
}
