import type { Metadata } from "next";
import { ContactSection } from "./_components/contact-section";
import { Faq } from "./_components/faq";
import { GlassNav } from "./_components/glass-nav";
import { HeroDark } from "./_components/hero-dark";
import { Mission } from "./_components/mission";
import { Premium } from "./_components/premium";
import { Proof } from "./_components/proof";
import { SiteFooter } from "./_components/site-footer";
import { WhyFitr8 } from "./_components/why-fitr8";

export const metadata: Metadata = {
  title: "FITR8 | Nutrition, workouts & progress together",
  description:
    "Track your meals, log your workouts, and discover what to do next. Everything you need to reach your fitness goals, all in one place.",
};

/** Public landing page (docs/WEBSITE.md). "Start for free" opens /login (Google first, then onboarding for new people). */
export default function LandingPage() {
  return (
    <>
      <GlassNav />
      <main className="bg-black">
        {/* The new Figma landing (2026-11-30): the old light sections were removed at the user's request. */}
        <HeroDark />
        <Mission />
        <WhyFitr8 />
        <Premium />
        <Proof />
        <Faq />
        <ContactSection heading="h2" />
      </main>
      <SiteFooter />
    </>
  );
}
