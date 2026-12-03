/**
 * Where to send someone after sign-in (`?next=`): a path on this site only, or `fallback`.
 * A plain "starts with one /" check is not enough: browsers drop tabs and line breaks from URLs,
 * so "/\t/evil.com" becomes "//evil.com" (another host). Control characters and backslashes are
 * refused, the result must resolve to this origin, and /login itself is refused (a loop).
 */
export function safeNext(value: unknown, fallback = "/home"): string {
  if (typeof value !== "string" || !value.startsWith("/") || value.length > 2000) return fallback;
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  const base = "https://fitr8.invalid";
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    return fallback;
  }
  if (url.origin !== base) return fallback;
  if (url.pathname === "/login" || url.pathname.startsWith("/login/")) return fallback;
  return `${url.pathname}${url.search}${url.hash}`;
}
