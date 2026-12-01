import type { Metadata } from "next";
import { Home } from "lucide-react";
import { StatusButton, StatusPage } from "./(marketing)/_components/status-page";

export const metadata: Metadata = {
  title: "Page not found | FITR8",
  description: "This page doesn't exist. Head back to FITR8.",
};

/** Every unmatched URL and every `notFound()` (2026-12-02): the dark FITR8 404. */
export default function NotFound() {
  return (
    <StatusPage
      code="404"
      plate="/landing/plate-404.webp"
      title={
        <>
          Wrong turn. <span className="text-[#d4f54a]">No sweat.</span>
        </>
      }
      body="This page doesn't exist, or it has moved. Happens to the best of us."
      actions={
        <>
          <StatusButton href="/">
            <Home className="size-[18px]" aria-hidden />
            Back to home
          </StatusButton>
          <StatusButton href="/contact" variant="outline">
            Report a broken link
          </StatusButton>
        </>
      }
    />
  );
}
