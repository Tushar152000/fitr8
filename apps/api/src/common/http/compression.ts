import compression from "compression";
import type { Request, Response } from "express";

/**
 * Response compression (gzip/deflate) for JSON and text over 1 KB. Cloud Run and
 * its front end don't compress (checked 2026-12-04: no Content-Encoding from api.fitr8.com).
 * Server-sent events (the coach's stream) are never compressed: the compressor buffers, and each
 * event must reach the app as soon as it is written.
 */
export function responseCompression() {
  return compression({
    filter: (req: Request, res: Response) =>
      !String(res.getHeader("Content-Type") ?? "").startsWith("text/event-stream") &&
      compression.filter(req, res),
  });
}
