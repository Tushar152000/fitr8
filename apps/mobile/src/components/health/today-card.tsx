import type { HealthSummaryDto } from "@fitr8/contracts";
import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";
import { HeartPulse, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { PressableScale, Text } from "@/components/ui";
import { useMe } from "@/lib/auth";
import { healthAdapter } from "@/lib/health";
import { healthStatusQuery, healthSummaryQuery } from "@/lib/queries";
import { makeStyles, radius, useColors } from "@/lib/theme";
import { sampleHealthSummary } from "./sample";

const HIDE_KEY = (userId: string) => `fitr8.health.prompt.hidden.${userId}`;

export type HealthToday =
  | { kind: "none" }
  | { kind: "prompt"; label: string; hide: () => void }
  | { kind: "loading" }
  | { kind: "ready"; s: HealthSummaryDto; source: string; sample?: boolean };

/**
 * What Home shows for health: today's numbers once Apple Health / Health Connect is connected
 * ("ready", or "loading" while they arrive), before that one small prompt that can be hidden for good
 * ("prompt"), else nothing. Home shows "ready" as `RecoveryCard` beside Hydration and
 * `StepsSleepCard` under them (`home-cards.tsx`).
 * Development builds only (`__DEV__`: Expo Go, local runs) get sample numbers with a "Sample data"
 * tag while nothing is connected, to preview the design (user request 2026-11-28).
 */
export function useHealthToday(): HealthToday {
  const me = useMe();
  const adapter = healthAdapter();
  const status = useQuery({ ...healthStatusQuery, enabled: adapter != null });
  const connected = Boolean(adapter && status.data?.connections.some((x) => x.platform === adapter.platform));
  const summary = useQuery({ ...healthSummaryQuery, enabled: connected });
  const [hidden, setHidden] = useState<boolean | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const v =
          Platform.OS === "web"
            ? globalThis.localStorage?.getItem(HIDE_KEY(me.id))
            : await SecureStore.getItemAsync(HIDE_KEY(me.id));
        setHidden(v === "1");
      } catch {
        setHidden(false);
      }
    })();
  }, [me.id]);

  if (__DEV__ && !connected)
    return { kind: "ready", s: sampleHealthSummary(), source: adapter?.label ?? "Apple Health", sample: true };
  if (!adapter || !status.data) return { kind: "none" };
  if (!connected) {
    if (hidden !== false) return { kind: "none" };
    return {
      kind: "prompt",
      label: adapter.label,
      hide: () => {
        setHidden(true);
        void (async () => {
          try {
            if (Platform.OS === "web") globalThis.localStorage?.setItem(HIDE_KEY(me.id), "1");
            else await SecureStore.setItemAsync(HIDE_KEY(me.id), "1");
          } catch {
            // Shows again next launch at worst.
          }
        })();
      },
    };
  }
  return summary.data ? { kind: "ready", s: summary.data, source: adapter.label } : { kind: "loading" };
}

/** The "Connect Apple Health / Health Connect" prompt, with × to hide it for good. */
export function HealthConnectPrompt({ label, onHide }: { label: string; onHide: () => void }) {
  const c = useColors();
  const styles = useStyles();
  return (
    <PressableScale accessibilityRole="button" onPress={() => router.push("/health/connect")} style={styles.prompt}>
      <View style={styles.icon}>
        <HeartPulse size={18} color={c.white} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={700}>Connect {label}</Text>
        <Text size={13} color={c.ink2}>
          See steps, sleep, heart rate and recovery here.
        </Text>
      </View>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Hide this"
        hitSlop={8}
        onPress={onHide}
        style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", margin: -10 }}
      >
        <X size={18} color={c.ink3} />
      </PressableScale>
    </PressableScale>
  );
}

const useStyles = makeStyles((c) => ({
  prompt: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: radius.card,
    backgroundColor: c.surface,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: c.fat,
    alignItems: "center",
    justifyContent: "center",
  },
}));
