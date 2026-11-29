import QRCode from "qrcode";
import { Wordmark } from "@/components/wordmark";
import { ComingSoon, StoreBadges, storeLinks } from "@/components/store-links";
import { PhoneShowcase } from "./phone-showcase";

/** Where the QR code points: a store listing once live, else the website (it shows the badges). */
const SITE = "https://www.fitr8.com";

/**
 * The landing hero from the new Figma (2026-11-30): black (the frosted-glass nav is `GlassNav`,
 * fixed above the whole page), the QR code in lime corner brackets on the left, the phone
 * playing the app like a demo video in the middle (`PhoneShowcase`), the store badges on the right
 * (or "coming soon" until the app is live: Apple allows the badge only for available apps), and a
 * glowing perspective grid floor.
 */
export async function HeroDark() {
  const links = storeLinks();
  const qrTarget = links.ios ?? links.android ?? SITE;
  const qr = await QRCode.toString(qrTarget, {
    type: "svg",
    margin: 0,
    errorCorrectionLevel: "M",
    color: { dark: "#ffffffff", light: "#00000000" },
  });

  return (
    <section id="top" className="relative overflow-hidden bg-black text-white">
      <h1 className="sr-only">FITR8: nutrition, workouts and progress, together</h1>

      <div
        id="download"
        className="relative z-10 mx-auto grid min-h-[100svh] max-w-[1200px] scroll-mt-28 content-center items-center gap-10 px-6 pt-28 pb-12 lg:grid-cols-[1fr_auto_1fr] lg:pt-28 lg:pb-14"
      >
        {/* QR in lime corner brackets (desktop: on a phone you'd tap the badges instead). Until the
            app is live (2026-11-30, launching in a few days) the code is blurred under a "few days"
            note, and the brackets breathe; once a store link is set it turns sharp and scannable. */}
        <div className="hidden flex-col items-center gap-5 lg:flex">
          <div className="relative p-5">
            {(
              [
                "top-0 left-0 border-t-2 border-l-2 rounded-tl-lg [--qr-dx:-4px] [--qr-dy:-4px]",
                "top-0 right-0 border-t-2 border-r-2 rounded-tr-lg [--qr-dx:4px] [--qr-dy:-4px]",
                "bottom-0 left-0 border-b-2 border-l-2 rounded-bl-lg [--qr-dx:-4px] [--qr-dy:4px]",
                "bottom-0 right-0 border-b-2 border-r-2 rounded-br-lg [--qr-dx:4px] [--qr-dy:4px]",
              ] as const
            ).map((pos) => (
              <span
                key={pos}
                aria-hidden
                className={`absolute size-7 border-[#c6e04a] motion-safe:animate-[qr-breathe_2.8s_ease-in-out_infinite] ${pos}`}
              />
            ))}
            <div
              role="img"
              aria-label={
                links.live
                  ? "QR code to get the FITR8 app"
                  : "QR code, active once the app launches"
              }
              className={`size-[168px] transition-[filter,opacity] duration-700 [&>svg]:size-full ${
                links.live ? "" : "opacity-60 blur-[6px]"
              }`}
              dangerouslySetInnerHTML={{ __html: qr }}
            />
            {!links.live && (
              <div className="absolute inset-0 grid place-items-center">
                <span className="flex flex-col items-center gap-1 rounded-2xl border border-white/15 bg-black/55 px-4 py-3 text-center shadow-[0_10px_40px_-10px_rgba(0,0,0,0.9)] backdrop-blur-md">
                  <span className="relative flex size-2.5">
                    <span className="absolute inline-flex size-full animate-ping rounded-full bg-[#c6e04a] opacity-60 motion-reduce:hidden" />
                    <span className="relative inline-flex size-2.5 rounded-full bg-[#c6e04a]" />
                  </span>
                  <span className="mt-1 text-[14px] leading-tight font-semibold text-white">
                    Launching
                    <br />
                    in a few days
                  </span>
                </span>
              </div>
            )}
          </div>
          <p className="flex items-center gap-2 text-[15px] text-white/80">
            {links.live ? "Scan to get" : "Soon: scan to get"}{" "}
            <Wordmark className="h-[12px] w-auto text-white" title="FITR8" />
          </p>
        </div>

        <PhoneShowcase />

        <div className="flex flex-col items-center gap-3 lg:items-center">
          {links.live ? (
            <StoreBadges className="flex-col items-center" />
          ) : (
            <ComingSoon onBrand className="bg-white/10" />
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
              "linear-gradient(rgba(180,220,72,0.7) 1px, transparent 1px), linear-gradient(90deg, rgba(180,220,72,0.7) 1px, transparent 1px)",
            backgroundSize: "30px 30px",
            // Fades out at the very bottom too, so it melts into the mission section below.
            maskImage:
              "linear-gradient(to top, transparent 0%, transparent 3%, black 24%, black 40%, rgba(0,0,0,0.6) 62%, transparent 90%), radial-gradient(ellipse 46% 100% at 50% 100%, black 30%, transparent 76%)",
            maskComposite: "intersect",
            WebkitMaskImage:
              "linear-gradient(to top, transparent 0%, transparent 3%, black 24%, black 40%, rgba(0,0,0,0.6) 62%, transparent 90%), radial-gradient(ellipse 46% 100% at 50% 100%, black 30%, transparent 76%)",
            WebkitMaskComposite: "source-in",
          }}
        />
        {/* No glow here: the mission section's glow straddles the boundary (a glow inside this
            section would be cut off at its bottom edge, leaving a seam). */}
      </div>
    </section>
  );
}
