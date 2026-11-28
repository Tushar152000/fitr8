import type { Metadata } from "next";
import { Faq } from "./_components/faq";
import { Features } from "./_components/features";
import { FinalCta } from "./_components/final-cta";
import { FromTheBlog } from "./_components/from-the-blog";
import { Hero } from "./_components/hero";
import { HowItWorks } from "./_components/how-it-works";
import { Plans } from "./_components/plans";
import { SiteFooter } from "./_components/site-footer";
import { SiteHeader } from "./_components/site-header";
import { Stats } from "./_components/stats";
import { TargetCalculator } from "./_components/target-calculator";
import { TrackBand } from "./_components/track-band";

export const metadata: Metadata = {
  title: "FITR8 | Nutrition, workouts & progress together",
  description:
    "Track your meals, log your workouts, and discover what to do next. Everything you need to reach your fitness goals, all in one place.",
};

/** Public landing page (docs/WEBSITE.md). "Start for free" opens /login (Google first, then onboarding for new people). */
export default function LandingPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <TrackBand />
        <Features />
        <HowItWorks />
        <TargetCalculator />
        <Stats />
        <FromTheBlog />
        <Plans />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
    </>
  );
}
