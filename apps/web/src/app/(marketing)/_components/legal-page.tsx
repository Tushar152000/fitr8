import { SiteFooter } from "./site-footer";
import { GlassNav } from "./glass-nav";

/**
 * Shared frame for /privacy, /terms and /community-guidelines: glass nav and footer, one readable
 * column (dark theme). `action` sits beside the date (empty today: the Share
 * button was removed 2026-12-02 at the user's request).
 */
export function LegalPage({
  title,
  updated,
  intro,
  action,
  children,
}: {
  title: string;
  /** e.g. "14 October 2026" */
  updated: string;
  intro: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <>
      <GlassNav />
      <main className="bg-black">
        <article className="mx-auto max-w-[760px] px-5 pt-36 pb-20 sm:px-8 sm:pt-44 sm:pb-28 [&_a]:font-semibold [&_a]:text-fitr8 [&_a]:underline-offset-4 hover:[&_a]:underline [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:text-[24px] [&_h2]:leading-tight [&_h2]:font-semibold [&_h2]:tracking-[-0.02em] [&_h3]:mt-6 [&_h3]:mb-2 [&_h3]:font-semibold [&_li]:mt-1.5 [&_p]:mt-3 [&_p]:text-ink-2 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:text-ink-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="!mt-0 text-[13px] font-semibold tracking-[0.08em] !text-fitr8 uppercase">
              Last updated {updated}
            </p>
            {action}
          </div>
          <h1 className="mt-3 text-[38px] leading-[1.1] font-medium tracking-[-0.03em] sm:text-[52px]">
            {title}
          </h1>
          <div className="mt-5 text-lg text-ink-2">{intro}</div>
          {children}
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
