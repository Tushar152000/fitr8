/**
 * Follow-up questions. The coach ends a reply with a block the user never sees as text:
 *
 *   <follow_ups>
 *   What should I eat before a run?
 *   How much protein is in paneer?
 *   </follow_ups>
 *
 * The app shows them as tappable chips. `FollowUpStream` hides the block from the live text stream;
 * `splitFollowUps` separates it from a finished reply (for storage and for transcripts).
 */

const OPEN = "<follow_ups>";
const CLOSE = "</follow_ups>";
const MAX_ITEMS = 3;
const MAX_LENGTH = 90;

/** The reply text without the block, and the questions it held (at most three, trimmed, deduped). */
export function splitFollowUps(text: string): { text: string; suggestions: string[] } {
  const start = text.indexOf(OPEN);
  if (start === -1) return { text, suggestions: [] };
  const end = text.indexOf(CLOSE, start);
  const body = text.slice(start + OPEN.length, end === -1 ? undefined : end);
  const after = end === -1 ? "" : text.slice(end + CLOSE.length);
  return {
    text: (text.slice(0, start) + after).trimEnd(),
    suggestions: parseItems(body),
  };
}

function parseItems(body: string): string[] {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const raw of body.split("\n")) {
    // Tolerate list markers the model may add ("- ", "1. ", "• ").
    const item = raw
      .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, "")
      .trim()
      .replace(/^"(.*)"$/, "$1");
    if (!item || item.length > MAX_LENGTH || seen.has(item.toLowerCase())) continue;
    seen.add(item.toLowerCase());
    items.push(item);
    if (items.length === MAX_ITEMS) break;
  }
  return items;
}

/**
 * Passes streamed text through until the block starts, then holds the rest back. Text that might be
 * the start of the marker ("<fol") is held until the next delta decides it.
 */
export class FollowUpStream {
  private pending = "";
  private hidden = false;

  /** The part of `delta` that is safe to show now. */
  push(delta: string): string {
    if (this.hidden) return "";
    const text = this.pending + delta;
    const start = text.indexOf(OPEN);
    if (start !== -1) {
      this.hidden = true;
      this.pending = "";
      return trimTrailingNewlines(text.slice(0, start));
    }
    // Hold back the longest tail that could still grow into the marker, and the blank space before
    // it (so the reply doesn't end on the newlines that led up to the block).
    const marker = partialMarker(text);
    const keep = marker + (text.slice(0, text.length - marker).match(/\s*$/)?.[0].length ?? 0);
    this.pending = text.slice(text.length - keep);
    return text.slice(0, text.length - keep);
  }

  /** At the end of a model turn: text held back that turned out not to be the marker. */
  flush(): string {
    const rest = this.hidden ? "" : this.pending;
    this.pending = "";
    // Each model turn of the agent loop gets a fresh start (the block is only in the last one).
    this.hidden = false;
    return rest;
  }
}

function partialMarker(text: string): number {
  for (let n = Math.min(OPEN.length - 1, text.length); n > 0; n--) {
    if (OPEN.startsWith(text.slice(text.length - n))) return n;
  }
  return 0;
}

const trimTrailingNewlines = (s: string) => s.replace(/\s+$/, "");
