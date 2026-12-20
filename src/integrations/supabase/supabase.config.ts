export interface SupabaseConfig {
  url: string;
  publishableKey: string;
  /** Server-only key for Storage and removing guests; both are off without it. */
  secretKey: string | null;
}

export const SUPABASE_CONFIG = Symbol('SUPABASE_CONFIG');

export function getSupabaseConfig(): SupabaseConfig {
  const url = process.env.SUPABASE_URL;
  const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY must be configured',
    );
  }

  return {
    url,
    publishableKey,
    secretKey: process.env.SUPABASE_SECRET_KEY || null,
  };
}
