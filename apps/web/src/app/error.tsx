"use client";

import { Home, RotateCcw } from "lucide-react";
import dynamic from "next/dynamic";
import { StatusButton } from "./(marketing)/_components/status-button";

// The error page's look (nav, playable code, footer) loads only when an error happens
// (2026-12-04): this boundary is part of every route's bundle.
const StatusPage = dynamic(() =>
  import("./(marketing)/_components/status-page").then((m) => m.StatusPage),
);

/**
 * Anything that throws while rendering a page (2026-12-02): the dark FITR8 error page, with
 * "Try again" (`retry` re-fetches and re-renders) and the error digest for support.
 */
export default function ErrorPage({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return (
    <StatusPage
      code="500"
      title={
        <>
          That rep didn&apos;t go up. <span className="text-[#d4f54a]">Go again?</span>
        </>
      }
      body="Something broke on our side. Give it another go; if it keeps failing, tell us and we'll fix it."
      actions={
        <>
          <StatusButton onClick={() => retry()}>
            <RotateCcw className="size-[18px]" aria-hidden />
            Try again
          </StatusButton>
          <StatusButton href="/" variant="outline">
            <Home className="size-[18px]" aria-hidden />
            Back to home
          </StatusButton>
        </>
      }
      footnote={error.digest ? <>Reference: {error.digest}</> : null}
    />
  );
}
