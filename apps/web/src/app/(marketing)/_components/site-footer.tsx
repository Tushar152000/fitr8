import { FooterReveal } from "./footer-reveal";
import { FooterBody, FooterGlow } from "./site-footer-parts";

/**
 * Footer (new Figma, 2026-11-30): black fading into olive at the bottom (`FooterGlow`), then the
 * links and fine print (`FooterBody`, in `site-footer-parts.tsx`). `FooterReveal` gives the scroll
 * parallax: the content settles into place and the olive light brightens as you arrive.
 */
export function SiteFooter() {
  return (
    <footer className="bg-black text-[14px] text-white/75">
      <FooterReveal glow={<FooterGlow />}>
        <FooterBody />
      </FooterReveal>
    </footer>
  );
}
