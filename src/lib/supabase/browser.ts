"use client";

import { createClient } from "@supabase/supabase-js";
import { getSupabasePublicConfig } from "@/lib/env";

/**
 * Minimal browser Supabase client used ONLY for uploading product videos
 * to a server-signed upload URL (`createSignedUploadUrl`).
 *
 * No session is stored here — the signed token itself authorizes the
 * single upload, so the browser never needs the admin's auth cookies.
 */
let browserClient: ReturnType<typeof createClient> | null = null;

export function getSupabaseBrowserClient() {
  if (!browserClient) {
    const { supabaseUrl, supabaseAnonKey } = getSupabasePublicConfig();
    browserClient = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return browserClient;
}
