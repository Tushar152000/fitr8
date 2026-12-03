import { OfflineBanner } from "@/components/offline-banner";
import { SignInRedirect } from "@/components/sign-in-redirect";
import { viewerOrNull } from "@/lib/server/api";

/**
 * Every page under (app) requires a signed-in user. Signed out: `SignInRedirect` sends them to
 * /login?next=<this page> (a layout can't read the URL on the server; 2026-12-04). Tab screens get a
 * sidebar on desktop ((tabs)/layout); full-screen flows keep a centred 480 px column (AppColumn).
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await viewerOrNull();
  if (!viewer) return <SignInRedirect />;
  return (
    <div className="flex min-h-dvh flex-col bg-ground">
      <OfflineBanner />
      {children}
    </div>
  );
}
