import { notFound } from "next/navigation";
import type { BlogPostPageDto } from "@fitr8/contracts";

/** ?page=N as a positive integer (anything else → 1). */
export function pageParam(value: string | string[] | undefined): number {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : 1;
}

/**
 * What a list shows when the API can't be reached: an empty page. `total: -1` marks it as a
 * fallback, so `requirePageInRange` never turns an outage into a 404.
 */
export const unreachableList = (page: number): BlogPostPageDto => ({
  posts: [],
  page,
  pages: 1,
  total: -1,
});

/** ?page past the last page (e.g. /blog?page=999) is a 404, not an empty 200 (2026-12-04). */
export function requirePageInRange(page: number, list: BlogPostPageDto): void {
  if (list.total >= 0 && page > 1 && page > list.pages) notFound();
}
