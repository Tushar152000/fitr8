/**
 * One shared scroll/resize loop for every scroll-driven effect on a page (2026-12-04, audit: ~17
 * separate listeners each measured and wrote styles in their own frame callback, forcing a layout
 * per element per frame). On scroll or resize a single requestAnimationFrame runs every job's
 * `read` (layout measurements only) and then every job's `write` (style changes only), so the
 * browser lays out once per frame however many effects are on the page.
 */
export type ScrollJob = {
  /** Measure (getBoundingClientRect, scrollY, innerHeight); never write styles here. */
  read: () => void;
  /** Apply what `read` measured; never measure here. */
  write: () => void;
};

const jobs = new Set<ScrollJob>();
let raf = 0;

function frame() {
  raf = 0;
  for (const job of jobs) job.read();
  for (const job of jobs) job.write();
}

/** Run every job on the next frame (call from a `write` to keep animating, e.g. eased motion). */
export function requestScrollFrame() {
  if (!raf && jobs.size) raf = requestAnimationFrame(frame);
}

/**
 * Registers a job and runs it once right away (so nothing shows a frame in the wrong place), then
 * on every scroll/resize frame; returns the cleanup.
 */
export function onScrollFrame(job: ScrollJob): () => void {
  if (jobs.size === 0) {
    window.addEventListener("scroll", requestScrollFrame, { passive: true });
    window.addEventListener("resize", requestScrollFrame);
  }
  jobs.add(job);
  job.read();
  job.write();
  return () => {
    jobs.delete(job);
    if (jobs.size === 0) {
      window.removeEventListener("scroll", requestScrollFrame);
      window.removeEventListener("resize", requestScrollFrame);
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}
