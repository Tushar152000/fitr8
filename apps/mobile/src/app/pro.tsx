import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { CompareTable } from "@/components/premium/info/compare-table";
import { FEATURES } from "@/components/premium/info/data";
import { FeatureList } from "@/components/premium/info/feature-list";
import { PremiumHero } from "@/components/premium/info/hero";
import { Button, PageHeader, Screen, Text } from "@/components/ui";
import { track } from "@/lib/analytics";
import type { PremiumSource } from "@/lib/premium";
import { useColors } from "@/lib/theme";
import { usePremiumScreen } from "@/lib/use-premium-screen";

const SOURCES: PremiumSource[] = [
  "profile",
  "locked_photo",
  "locked_barcode",
  "locked_label",
  "locked_coach",
  "locked_reminders",
  "locked_workouts",
  "locked_export",
  "workout_tab",
];

/**
 * The Premium screen: informational only. The app sells nothing (owner decision 2026-12-02; App
 * Store 3.1.1 / 3.1.3, Google Play payments policy; see lib/premium.ts), so there are no prices, no
 * buy / trial / restore buttons and nothing that says where Premium is sold. It shows what Premium
 * adds (a preview of the feature the person came for, `?source=`), the features and the Free vs
 * Premium table, the account's plan and a neutral "Check again" that re-reads the server
 * (POST /api/billing/refresh): Premium on the account closes the screen and unlocks the feature.
 *
 * Never blocks: back and "Close" return to where the user was. Already Premium (a stale link, a
 * reload): usePremiumScreen leaves, back or to Profile.
 */
export default function ProScreen() {
  const c = useColors();
  const params = useLocalSearchParams<{ source?: string }>();
  const source: PremiumSource = SOURCES.includes(params.source as PremiumSource)
    ? (params.source as PremiumSource)
    : "profile";
  const screen = usePremiumScreen(source);
  const [open, setOpen] = useState<string>(
    source === "workout_tab" || source === "locked_workouts"
      ? "workouts"
      : source === "locked_export"
        ? "export"
        : FEATURES[0]!.key,
  );

  if (screen.premium) return null;

  const status =
    screen.billing?.webStatus === "due" ? "Premium is paused: a payment is due." : "Your account is on the free plan.";

  return (
    <Screen
      footer={
        <View style={{ gap: 8 }}>
          <Text variant="labelMedium" color={c.ink2} center accessibilityLiveRegion="polite">
            {screen.note ?? status}
          </Text>
          <Button height={50} variant="secondary" onPress={screen.check} loading={screen.checking}>
            Check again
          </Button>
          <Text
            variant="captionStrong"
            color={c.ink2}
            center
            onPress={screen.close}
            accessibilityRole="button"
            suppressHighlighting
            style={{ paddingVertical: 6 }}
          >
            Close
          </Text>
        </View>
      }
    >
      <PageHeader eyebrow="FITR8" title="Premium" onBack={screen.close} />
      <PremiumHero source={source} />
      <FeatureList
        open={open}
        onExpand={(key) => {
          setOpen(key);
          track("paywall_feature_expanded", { feature: key });
        }}
      />
      <CompareTable />
    </Screen>
  );
}
