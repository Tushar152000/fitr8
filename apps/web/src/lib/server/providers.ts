import { apiBaseUrl } from "@/lib/api-base";
import type { ProvidersDto } from "@fitr8/contracts";

/**
 * Which sign-in methods the API offers. If it can't be reached, still show Google. Cached for 5
 * minutes (2026-12-04): it only changes with the API's config, and /login is visited a lot.
 */
export async function signInProviders(): Promise<ProvidersDto> {
  try {
    const res = await fetch(`${apiBaseUrl()}/api/auth/providers`, { next: { revalidate: 300 } });
    if (res.ok) return (await res.json()) as ProvidersDto;
  } catch {
    // fall through
  }
  return { google: true, apple: false, appleWeb: null, dev: false };
}
