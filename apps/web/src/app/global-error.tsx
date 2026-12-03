"use client";

import "./globals.css";
import { RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { StatusButton } from "./(marketing)/_components/status-button";

// The error page's look (nav, playable code, footer) loads only when an error happens
// (2026-12-04): this boundary is part of every route's bundle.
const StatusPage = dynamic(() =>
  import("./(marketing)/_components/status-page").then((m) => m.StatusPage),
);

/**
 * Errors in the root layout itself (2026-12-02). Replaces the whole document, so it brings its own
 * html/body and stylesheet; the look is the same dark FITR8 error page.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <html lang="en" className="bg-black">
      <body>
        <title>Something went wrong | FITR8</title>
        <StatusPage
          code="500"
          title={
            <>
              That rep didn&apos;t go up. <span className="text-[#d4f54a]">Go again?</span>
            </>
          }
          body="FITR8 couldn't load. Try again in a moment; if it keeps happening, tell us and we'll fix it."
          actions={
            <>
              <StatusButton onClick={() => retry()}>
                <RotateCcw className="size-[18px]" aria-hidden />
                Try again
              </StatusButton>
              <StatusButton href="/" variant="outline">
                Back to home
              </StatusButton>
            </>
          }
          footnote={error.digest ? <>Reference: {error.digest}</> : null}
        />
      </body>
    </html>
  );
}
