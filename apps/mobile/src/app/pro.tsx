import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { CompareTable } from "@/components/premium/info/compare-table";
import { FEATURES } from "@/components/premium/info/data";
import { FeatureList } from "@/components/premium/info/feature-list";
import { PremiumHero } from "@/components/premium/info/hero";
import { PlanPicker } from "@/components/premium/info/plan-picker";
import { CheckFooter, PurchaseFooter } from "@/components/premium/info/purchase-footer";
import { PageHeader, Screen } from "@/components/ui";
import { track } from "@/lib/analytics";
import type { PremiumSource } from "@/lib/premium";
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
 * The Premium screen (docs/PREMIUM.md). It shows what Premium adds (a preview of the feature the
 * person came for, `?source=`), and, in a build with store billing, sells it through the App Store /
 * Google Play (2026-12-05): the plan picker (yearly first), one buy button with the store's terms,
 * Restore, Terms, Privacy and an always-visible "Not now". Without store billing it only explains
 * Premium and offers "Check again". Never blocks: back and "Not now" return to where the user was.
 * Already Premium (a stale link, a purchase that just went through): usePremiumScreen leaves.
 */
export default function ProScreen() {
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

  return (
    <Screen footer={screen.sells ? <PurchaseFooter screen={screen} /> : <CheckFooter screen={screen} />}>
      <PageHeader eyebrow="FITR8" title="Premium" onBack={screen.close} />
      <PremiumHero source={source} />
      {screen.sells && (
        <PlanPicker
          loading={screen.loadingPrices}
          picked={screen.picked}
          disabled={screen.busy !== null || screen.pending}
          onPick={screen.pick}
          saving={screen.saving}
          perDayUnder={screen.perDayUnder}
          perMonth={screen.perMonth}
          yearPrice={screen.yearPrice}
          monthPrice={screen.monthPrice}
        />
      )}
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
