import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { api } from "./api";
import { useAuth } from "./auth";
import { queryClient } from "./query";

/** The phone's time zone, or null if the platform can't say. */
function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/**
 * Keeps the account's time zone in step with the phone (travel, or a wrong zone at onboarding):
 * on launch and whenever the app comes back to the foreground, a differing zone is sent to
 * PATCH /api/profile/timezone. That changes only the zone (no plan recompute, and daily limits
 * keep their window), then the day-based screens are re-read. Failures are silent: next foreground
 * tries again.
 */
export function useTimezoneSync() {
  const { me, refresh } = useAuth();
  const saved = me?.profile?.timezone ?? null;
  const sending = useRef(false);

  useEffect(() => {
    if (!saved) return; // not onboarded yet: onboarding sends the zone itself
    const check = async () => {
      const zone = deviceTimeZone();
      if (!zone || zone === saved || sending.current) return;
      sending.current = true;
      try {
        await api("/api/profile/timezone", { method: "PATCH", json: { timezone: zone } });
        await refresh().catch(() => undefined);
        for (const key of ["day", "water", "usage", "streak", "calendar", "training", "workout"]) {
          void queryClient.invalidateQueries({ queryKey: [key] });
        }
      } catch {
        // Offline or refused: try again on the next foreground.
      } finally {
        sending.current = false;
      }
    };
    void check();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void check();
    });
    return () => sub.remove();
  }, [saved, refresh]);
}
