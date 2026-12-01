import { Smartphone } from "lucide-react";
import Image from "next/image";
import { StoreBadgeLink } from "@/components/store-badge-link";
import { cn } from "@/lib/cn";

/**
 * Store listings, set once the app is published (env APP_STORE_URL, PLAY_STORE_URL; read when the
 * page renders). Until then every "get the app" spot shows "coming soon" instead of badges: Apple's
 * marketing rules allow the App Store badge only for apps that are available.
 */
export function storeLinks() {
  const ios = process.env.APP_STORE_URL || null;
  const android = process.env.PLAY_STORE_URL || null;
  return { ios, android, live: Boolean(ios || android) };
}

/** Linked badges for the stores that are live. */
export function StoreBadges({ className, shadow }: { className?: string; shadow?: boolean }) {
  const { ios, android } = storeLinks();
  const badge = cn(
    "h-[38px] w-auto rounded-[7px]",
    shadow && "shadow-[3px_3px_0_var(--color-fitr8-deep)]",
  );
  return (
    <div className={cn("flex flex-wrap gap-3", className)}>
      {ios && (
        <StoreBadgeLink href={ios} store="app_store">
          <Image
            src="/landing/badge-app-store.png"
            alt="Download on the App Store"
            width={114}
            height={38}
            className={badge}
          />
        </StoreBadgeLink>
      )}
      {android && (
        <StoreBadgeLink href={android} store="play_store">
          <Image
            src="/landing/badge-google-play.png"
            alt="Get it on Google Play"
            width={98}
            height={38}
            className={badge}
          />
        </StoreBadgeLink>
      )}
    </div>
  );
}

/** "Coming soon" pill used where badges will go. `onBrand` for purple backgrounds. */
export function ComingSoon({ onBrand, className }: { onBrand?: boolean; className?: string }) {
  return (
    <p
      className={cn(
        "inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold",
        onBrand ? "bg-white/12 text-white" : "bg-fitr8-lilac-soft text-fitr8",
        className,
      )}
    >
      <Smartphone className="size-4" aria-hidden />
      App coming soon to iPhone and Android
    </p>
  );
}

/** The Apple logo (monochrome, from Simple Icons). */
function AppleLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden>
      <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701" />
    </svg>
  );
}

/** The Google Play logo in its four colours (shape from Simple Icons). */
function GooglePlayLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        fill="#FBBC04"
        d="M22.018 13.298l-3.919 2.218-3.515-3.493 3.543-3.521 3.891 2.202a1.49 1.49 0 0 1 0 2.594z"
      />
      <path
        fill="#4285F4"
        d="M1.337.924a1.486 1.486 0 0 0-.112.568v21.017c0 .217.045.419.124.6l11.155-11.087L1.337.924z"
      />
      <path
        fill="#34A853"
        d="M13.544 10.989l3.258-3.238L3.45.195a1.466 1.466 0 0 0-.946-.179l11.04 10.973z"
      />
      <path
        fill="#EA4335"
        d="M13.544 13.056l-11 10.933c.298.036.612-.016.906-.183l13.324-7.54-3.23-3.21z"
      />
    </svg>
  );
}

/**
 * Before launch: two badge-shaped placeholders, "Coming soon to App Store" and "Coming soon to Google
 * Play" (user request 2026-12-01), with the real Apple and Google Play logos (user request, same
 * day; note both companies only license their logos inside the official badges). Not the official
 * badge artwork and not links. `StoreBadges` replaces them once a store link is set.
 */
export function StoreSoonBadges({ className }: { className?: string }) {
  const stores = [
    { name: "App Store", logo: <AppleLogo className="size-[22px] text-white" /> },
    { name: "Google Play", logo: <GooglePlayLogo className="size-5" /> },
  ] as const;
  return (
    <ul className={cn("flex flex-wrap gap-3", className)} aria-label="FITR8 app, coming soon">
      {stores.map(({ name, logo }) => (
        <li
          key={name}
          className="flex w-[196px] cursor-default items-center gap-3 rounded-2xl border border-white/12 bg-[linear-gradient(160deg,rgba(255,255,255,0.08),rgba(255,255,255,0.02))] px-4 py-2.5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_16px_40px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md select-none"
        >
          <span className="grid size-9 shrink-0 place-items-center">{logo}</span>
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="text-[10px] font-semibold tracking-[0.12em] text-[#d8f26a] uppercase">
              Coming soon to
            </span>
            <span className="text-[17px] font-semibold">{name}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
