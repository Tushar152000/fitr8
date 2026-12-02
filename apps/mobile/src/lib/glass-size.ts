import { DEFAULT_GLASS_ML, GLASS_SIZES } from "@fitr8/contracts";
import { useQuery } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { api } from "@/lib/api";
import { waterQuery } from "@/lib/queries";
import { queryClient } from "@/lib/query";
import type { WaterDay } from "@/lib/types";

export { GLASS_SIZES };

/**
 * The glass size one "+" tap on the Home hydration card adds.
 *
 * Saved on the account (`glassMl` on GET /api/water, changed with PUT /api/water/glass) since
 * 2026-12-02 (user: "1 glass quantity goes back to the default"): it was a per-phone value only,
 * so a reinstall, another phone or the web started at 250 ml again, and a choice made before the
 * stored value had loaded was overwritten by the old one. The phone keeps a copy so the card shows
 * the right size before the day loads (and offline); the account's value wins once it arrives.
 */
const KEY = "fitr8.glassMl";
/** Set once a size chosen on this phone before the account kept it has been sent to the account. */
const SYNCED_KEY = "fitr8.glassMl.synced";

const valid = (n: unknown): n is number => (GLASS_SIZES as readonly number[]).includes(n as number);

let local: number = DEFAULT_GLASS_ML;
/** The phone's copy: a size picked here before the account kept it (null: none). */
let legacy: number | null = null;
let loaded: Promise<void> | null = null;
/** The user picked a size this session: a slow read of the old copy must not undo it. */
let touched = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

async function getItem(key: string): Promise<string | null> {
  try {
    return Platform.OS === "web"
      ? (globalThis.localStorage?.getItem(key) ?? null)
      : await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

function setItem(key: string, value: string) {
  try {
    if (Platform.OS === "web") globalThis.localStorage?.setItem(key, value);
    else void SecureStore.setItemAsync(key, value).catch(() => {});
  } catch {
    // Private mode / blocked storage: the account still has it.
  }
}

function load() {
  loaded ??= Promise.all([getItem(KEY), getItem(SYNCED_KEY)]).then(([raw, synced]) => {
    const n = Number(raw);
    if (!valid(n) || touched) return;
    if (!synced) legacy = n;
    if (n !== local) {
      local = n;
      emit();
    }
  });
  return loaded;
}

function remember(ml: number) {
  local = ml;
  setItem(KEY, String(ml));
  emit();
}

/** The current glass size (ml): the account's, else this phone's copy, else 250. */
export function useGlassMl(): number {
  void load();
  const server = useQuery({ ...waterQuery, select: (d: WaterDay) => d.glassMl }).data;
  const cached = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => local,
    () => local,
  );

  useEffect(() => {
    if (!valid(server)) return; // an API without glass sizes yet: keep the phone's copy
    void load().then(() => {
      // A size picked on this phone before the account kept it: send it up once.
      if (legacy != null && legacy !== server && server === DEFAULT_GLASS_ML && !touched) {
        const ml = legacy;
        legacy = null;
        setGlassMl(ml);
        return;
      }
      legacy = null;
      setItem(SYNCED_KEY, "1");
      if (server !== local && !touched) remember(server);
    });
  }, [server]);

  return valid(server) ? server : cached;
}

/** Change the glass size: shows at once, saved to the account, put back if that fails. */
export function setGlassMl(ml: number) {
  if (!valid(ml)) return;
  touched = true;
  const before = queryClient.getQueryData<WaterDay>(waterQuery.queryKey);
  const previous = valid(before?.glassMl) ? before.glassMl : local;
  remember(ml);
  if (before) queryClient.setQueryData<WaterDay>(waterQuery.queryKey, { ...before, glassMl: ml });
  void api<WaterDay>("/api/water/glass", { method: "PUT", json: { ml } })
    .then((day) => {
      setItem(SYNCED_KEY, "1");
      // Only the size: a whole-day answer would wipe glasses still on their way.
      const now = queryClient.getQueryData<WaterDay>(waterQuery.queryKey);
      if (now) queryClient.setQueryData<WaterDay>(waterQuery.queryKey, { ...now, glassMl: day.glassMl });
    })
    .catch(() => {
      // Offline or refused: back to what the account has, so the card never shows a size it won't keep.
      remember(previous);
      const now = queryClient.getQueryData<WaterDay>(waterQuery.queryKey);
      if (now) queryClient.setQueryData<WaterDay>(waterQuery.queryKey, { ...now, glassMl: previous });
    });
}
