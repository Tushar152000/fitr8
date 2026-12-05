import type { Viewport } from "next";
import { marketingFontVars } from "@/lib/fitr8-fonts";

/** The dark site: a black browser bar to match, like the marketing pages. */
export const viewport: Viewport = { themeColor: "#000000" };

/**
 * Onboarding, plan and get-the-app screens: full width (desktop rail), the website's dark look
 * (`site-dark`, as in the marketing layout, 2026-12-05).
 */
export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={`${marketingFontVars} site-dark flex flex-1 flex-col bg-black font-jakarta text-white antialiased`}
    >
      {children}
    </div>
  );
}
