/**
 * Environment access helpers.
 *
 * Only NEXT_PUBLIC_* values may be read here — this module is safe to
 * import from client components. Server-only secrets (RESEND_API_KEY,
 * ADMIN_EMAIL) are read exclusively inside server modules.
 */

export function getSupabasePublicConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.local and fill them in."
    );
  }
  return { supabaseUrl: url, supabaseAnonKey: anonKey };
}

export function getSiteUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
    "http://localhost:3000"
  );
}
