import NetInfo from "@react-native-community/netinfo";
import { focusManager, onlineManager, QueryClient } from "@tanstack/react-query";
import { AppState, Platform } from "react-native";
import { ApiError } from "./api";
import { localYmd } from "./meal-param";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Don't retry auth or validation errors; do retry flaky networks.
      retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
    },
  },
});

/** Refetch when the app comes back to the foreground, and pause while offline. */
export function wireQueryLifecycle() {
  onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((s) => setOnline(s.isConnected !== false)));
  const sub = AppState.addEventListener("change", (status) => {
    if (Platform.OS !== "web") focusManager.setFocused(status === "active");
  });
  return () => sub.remove();
}

/**
 * After logging or editing food on `date` (YYYY-MM-DD; null/omitted = today). Precise on purpose
 * (2026-12-04 audit: it invalidated every ["day", *], so the Home pager refetched five days per
 * log): today's dashboard (Home's totals, the meal-reminder plan) and the logged day's own page,
 * the logged day's meal suggestions, usuals, streak, the logged month's calendar, Progress (on-target
 * share), today's scan count, and the workout fuel card when it's today.
 */
export function refreshDay(date?: string | null) {
  const day = date && date !== localYmd() ? date : null;
  queryClient.invalidateQueries({ queryKey: ["day"], exact: true });
  if (day) queryClient.invalidateQueries({ queryKey: ["day", day], exact: true });
  else queryClient.invalidateQueries({ queryKey: ["workout"] });
  queryClient.invalidateQueries({ queryKey: ["meal-suggestion", day ?? "today"] });
  queryClient.invalidateQueries({ queryKey: ["usuals"] });
  queryClient.invalidateQueries({ queryKey: ["streak"] });
  queryClient.invalidateQueries({ queryKey: ["calendar", (day ?? localYmd()).slice(0, 7)] });
  queryClient.invalidateQueries({ queryKey: ["progress"] });
  queryClient.invalidateQueries({ queryKey: ["usage"] }); // photo / label scans count against today's limit
}
