import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { useMe } from "../auth";
import { healthStatusQuery } from "../queries";
import { queryClient } from "../query";
import { healthAdapter } from "./index";
import { syncHealth } from "./sync";

/**
 * While the app is open: syncs Apple Health / Health Connect at launch and whenever the app comes
 * back to the foreground (at most every 15 minutes), if this phone's platform is connected. The
 * first check waits a few seconds after launch so it doesn't compete with Home's first requests.
 * Failures stay quiet: the next foreground retries.
 */
/** Launch work first (Home's day, water, plan): the health status check and first sync wait this long. */
const LAUNCH_DELAY_MS = 4000;

export function useHealthSync() {
  const me = useMe();
  const adapter = healthAdapter();
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSettled(true), LAUNCH_DELAY_MS);
    return () => clearTimeout(t);
  }, []);
  const status = useQuery({ ...healthStatusQuery, enabled: adapter != null && settled, staleTime: 10 * 60_000 });
  const connected = Boolean(adapter && status.data?.connections.some((c) => c.platform === adapter.platform));

  useEffect(() => {
    if (!connected) return;
    const go = () =>
      syncHealth(me.id)
        .then((r) => {
          if (r) void queryClient.invalidateQueries({ queryKey: ["health"] });
        })
        .catch(() => {});
    go();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") go();
    });
    return () => sub.remove();
  }, [connected, me.id]);
}
