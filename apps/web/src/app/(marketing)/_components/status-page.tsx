import { marketingFontVars } from "@/lib/fitr8-fonts";
import { GlassNav } from "./glass-nav";
import { StaticFooter } from "./site-footer-parts";
import { StatusArt } from "./status-art";

export { StatusButton } from "./status-button";

/**
 * The 404 and error pages (2026-12-02, user: "perfectly aligned with the website, must not be
 * simple"; then "no ERROR 404 pill, make the cursor play, it must not look AI-made, no Jump-to
 * links"). Same dark theme, glass nav and footer as every marketing page. Kept light (2026-12-04):
 * the error boundaries ship with every route, so no help chat and a still footer (`StaticFooter`).
 * The root not-found/error render outside the marketing layout, so this applies `site-dark` and the
 * fonts itself. The one idea: the code you can play with (`StatusArt`), over the hero's grid floor.
 * Plain component: works in the server not-found and the client error boundaries alike.
 */
export function StatusPage({
  code,
  plate,
  title,
  body,
  actions,
  footnote,
}: {
  code: string;
  /** An image for the "0" (transparent, round plate centred at 47 % / 57 %), else a ring. */
  plate?: string;
  title: React.ReactNode;
  body: string;
  actions: React.ReactNode;
  footnote?: React.ReactNode;
}) {
  return (
    <div
      className={`${marketingFontVars} site-dark min-h-dvh bg-black font-jakarta text-white antialiased`}
    >
      <GlassNav />
      <main>
        <section
          aria-labelledby="status-heading"
          className="relative isolate flex min-h-[100svh] items-center overflow-hidden px-4 pt-32 pb-28 sm:pt-36"
        >
          <Floor />
          <div className="mx-auto flex max-w-[760px] flex-col items-center text-center">
            <StatusArt code={code} plate={plate} />
            <h1
              id="status-heading"
              className="mt-6 text-[34px] leading-[1.1] font-medium tracking-[-0.03em] text-balance sm:text-[52px]"
            >
              {title}
            </h1>
            <p className="mt-4 max-w-[30em] text-[16px] leading-relaxed text-pretty text-white/60 sm:text-[18px]">
              {body}
            </p>
            <div className="mt-9 flex flex-wrap items-center justify-center gap-3">{actions}</div>
            {footnote ? <div className="mt-5 text-[13px] text-white/40">{footnote}</div> : null}
          </div>
        </section>
      </main>
      <StaticFooter />
    </div>
  );
}

/** The hero's lime grid floor and a faint olive light from the top: the site's own backdrop. */
function Floor() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-20">
      <div className="absolute -top-48 left-1/2 h-[420px] w-[80%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(ellipse,rgba(140,170,20,0.22),transparent_70%)] blur-2xl" />
      <div className="absolute inset-x-0 bottom-0 h-[420px] overflow-hidden">
        <div
          className="absolute inset-x-[-30%] bottom-0 h-[600px] origin-bottom"
          style={{
            transform: "perspective(420px) rotateX(56deg)",
            backgroundImage:
              "linear-gradient(rgba(180,220,72,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(180,220,72,0.3) 1px, transparent 1px)",
            backgroundSize: "30px 30px",
            maskImage:
              "linear-gradient(to top, transparent 0%, black 30%, rgba(0,0,0,0.5) 62%, transparent 90%), radial-gradient(ellipse 66% 100% at 50% 100%, black 45%, transparent 85%)",
            maskComposite: "intersect",
            WebkitMaskImage:
              "linear-gradient(to top, transparent 0%, black 30%, rgba(0,0,0,0.5) 62%, transparent 90%), radial-gradient(ellipse 66% 100% at 50% 100%, black 45%, transparent 85%)",
            WebkitMaskComposite: "source-in",
          }}
        />
      </div>
    </div>
  );
}
