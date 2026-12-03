import QRCode from "qrcode";
import { LogoMark } from "@/components/logo";
import { Wordmark } from "@/components/wordmark";
import { StoreBadges, StoreSoonBadges, storeLinks } from "@/components/store-links";
import { HeroPhone } from "./hero-phone";

/** Where the QR code points: a store listing once live, else the website (it shows the badges). */
const SITE = "https://www.fitr8.com";

/**
 * The landing hero from the new Figma (2026-11-30): black (the frosted-glass nav is `GlassNav`,
 * fixed above the whole page), the QR code in lime corner brackets on the left, the phone
 * playing the app like a demo video in the middle (`HeroPhone`: a Three.js model, the CSS `PhoneShowcase` without WebGL), the store badges on the right
 * (until the app is live, `StoreSoonBadges`: badge-shaped "Coming soon to App Store / Google Play",
 * not the official artwork and not links, since Apple allows its badge only for available apps), and a
 * glowing perspective grid floor.
 *
 * 2026-12-01 (user: "spread it to the navbar's width"): the grid is the nav's box (1200 px inside
 * a 16 px gutter, same as `GlassNav`), the QR card (compact, 124 px code) is centred in the left column and the store badges in the right (user requests).
 */
export async function HeroDark() {
  const links = storeLinks();
  const qrTarget = links.ios ?? links.android ?? SITE;
  const qr = await QRCode.toString(qrTarget, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "H", // the app icon covers the centre
    color: { dark: "#ffffffff", light: "#00000000" },
  });

  return (
    <section id="top" className="relative overflow-hidden bg-black text-white">
      <h1 className="sr-only">FITR8: nutrition, workouts and progress, together</h1>

      <div
        id="download"
        className="relative z-10 mx-auto grid min-h-[100svh] max-w-[1232px] scroll-mt-28 content-center items-center gap-10 px-4 pt-28 pb-12 lg:grid-cols-[1fr_auto_1fr] lg:pt-28 lg:pb-14"
      >
        {/* QR card (desktop: on a phone you'd tap the badges instead). Reworked 2026-12-01 (user:
            "better UI and UX"): a frosted glass card holding the code in lime corner brackets, the
            FITR8 app icon in its centre like a real app QR (error correction H so it still scans),
            a scanner line sweeping it, and the status underneath instead of over the code. Until the
            app is live the code is only softly frosted (it reads as a QR, "locked") with a
            "Launching in a few days" chip; once a store link is set it turns sharp and scannable. */}
        <div className="hidden flex-col items-center gap-3.5 lg:flex lg:justify-self-center">
          <div className="group relative rounded-[24px] border border-white/10 bg-[linear-gradient(160deg,rgba(255,255,255,0.08),rgba(255,255,255,0.02)_45%,rgba(198,224,74,0.06))] p-4 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-xl transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1">
            <div className="relative p-2.5">
              {(
                [
                  "top-0 left-0 border-t-2 border-l-2 rounded-tl-[10px] [--qr-dx:-3px] [--qr-dy:-3px]",
                  "top-0 right-0 border-t-2 border-r-2 rounded-tr-[10px] [--qr-dx:3px] [--qr-dy:-3px]",
                  "bottom-0 left-0 border-b-2 border-l-2 rounded-bl-[10px] [--qr-dx:-3px] [--qr-dy:3px]",
                  "bottom-0 right-0 border-b-2 border-r-2 rounded-br-[10px] [--qr-dx:3px] [--qr-dy:3px]",
                ] as const
              ).map((pos) => (
                <span
                  key={pos}
                  aria-hidden
                  className={`absolute size-5 border-[#c6e04a] motion-safe:animate-[qr-lock_3s_ease-out_infinite] ${pos}`}
                />
              ))}
              <div
                role="img"
                aria-label={
                  links.live
                    ? "QR code to get the FITR8 app"
                    : "QR code, active once the app launches"
                }
                className={`size-[124px] transition-[filter,opacity] duration-700 [&>svg]:size-full ${
                  links.live ? "" : "opacity-45 blur-[2.5px]"
                }`}
                dangerouslySetInnerHTML={{ __html: qr }}
              />
              {/* The app icon in the middle of the code. */}
              <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-[11px] bg-black p-[3px] shadow-[0_6px_20px_rgba(0,0,0,0.7)]">
                <LogoMark size={32} />
              </span>
              {/* Scanner: a lime laser line with a fading trail sweeps down the code, like a camera
                  reading it; hidden with reduced motion. */}
              <div
                aria-hidden
                className="pointer-events-none absolute inset-2.5 overflow-hidden rounded-md"
              >
                <div className="absolute inset-x-0 -top-6 h-6 opacity-0 motion-safe:animate-[qr-scan_3s_cubic-bezier(0.45,0,0.55,1)_infinite]">
                  <div className="h-full bg-linear-to-b from-transparent to-[#c6e04a]/30" />
                  <div className="h-0.5 rounded-full bg-[#d8f26a] shadow-[0_0_12px_2px_rgba(198,224,74,0.75)]" />
                </div>
              </div>
            </div>
          </div>
          {!links.live && (
            <span className="inline-flex items-center gap-2 rounded-full border border-[#c6e04a]/25 bg-[#c6e04a]/10 px-3.5 py-1.5 text-[13px] font-medium text-[#d8f26a]">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#c6e04a] opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex size-2 rounded-full bg-[#c6e04a]" />
              </span>
              Launching in a few days
            </span>
          )}
          {links.live ? (
            <p className="flex items-center gap-2 text-[14px] text-white/60">
              Scan with your phone camera to get
              <Wordmark className="h-[11px] w-auto text-white" title="FITR8" />
            </p>
          ) : (
            // A teaser, not an instruction (user request 2026-12-01): there's nothing to scan yet.
            <p className="flex items-center gap-2 text-[14px] text-white/60">
              <Wordmark className="h-[11px] w-auto text-white" title="FITR8" />
              is almost here
            </p>
          )}
        </div>

        <HeroPhone />

        <div className="flex flex-col items-center gap-3 lg:justify-self-center">
          {links.live ? (
            <StoreBadges className="flex-col items-center" />
          ) : (
            <StoreSoonBadges className="justify-center lg:flex-col" />
          )}
        </div>
      </div>

      {/* The glowing grid floor, fading into the black (lines brighter near you, gone at the horizon). */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[420px] overflow-hidden"
      >
        <div
          className="absolute inset-x-[-30%] bottom-0 h-[600px] origin-bottom"
          style={{
            transform: "perspective(420px) rotateX(56deg)",
            backgroundImage:
              "linear-gradient(rgba(180,220,72,0.42) 1px, transparent 1px), linear-gradient(90deg, rgba(180,220,72,0.42) 1px, transparent 1px)",
            backgroundSize: "30px 30px",
            // Fades out at the very bottom too, so it melts into the mission section below.
            maskImage:
              "linear-gradient(to top, transparent 0%, transparent 20%, black 46%, black 52%, rgba(0,0,0,0.6) 68%, transparent 92%), radial-gradient(ellipse 66% 100% at 50% 100%, black 45%, transparent 85%)",
            maskComposite: "intersect",
            WebkitMaskImage:
              "linear-gradient(to top, transparent 0%, transparent 20%, black 46%, black 52%, rgba(0,0,0,0.6) 68%, transparent 92%), radial-gradient(ellipse 66% 100% at 50% 100%, black 45%, transparent 85%)",
            WebkitMaskComposite: "source-in",
          }}
        />
        {/* The light on the floor (2026-12-01): a full-width olive band across the grid (user: "full
            width") plus a brighter pool under the phone,
            the band ends at the seam on the same faint olive (rgba(113,139,0,0.05)) that `Mission` starts
            with, full width, so the sides flow into the next section without a step. */}
        <div className="absolute inset-x-0 bottom-0 h-full bg-[radial-gradient(ellipse_60%_50%_at_50%_55%,rgba(150,180,30,0.12),transparent_72%),linear-gradient(to_top,rgba(113,139,0,0.05)_0%,rgba(113,139,0,0.06)_40%,transparent_80%)]" />
      </div>
    </section>
  );
}
