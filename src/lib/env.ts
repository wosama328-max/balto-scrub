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
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    // Accept both "example.com" and "https://example.com" so a freshly
    // added domain never produces relative/invalid canonical URLs.
    const withProtocol = /^https?:\/\//i.test(configured)
      ? configured
      : `https://${configured}`;
    return withProtocol.replace(/\/+$/, "");
  }

  // Vercel exposes the production domain even when NEXT_PUBLIC_SITE_URL
  // was not set yet (preview/production deployments).
  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (vercelHost) {
    return `https://${vercelHost.replace(/^https?:\/\//i, "").replace(/\/+$/, "")}`;
  }

  return "http://localhost:3000";
}
