import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { Crown, Download } from "lucide-react-native";
import { useState } from "react";
import { Platform } from "react-native";
import { MenuRow, StatusPill } from "@/components/ui";
import { apiText, errorMessage } from "@/lib/api";
import { handlePremiumError, openPremiumScreen, usePremium } from "@/lib/premium";

/**
 * Privacy & data → "Export my data": GET /api/export, a CSV of confirmed meal items, weigh-ins and
 * body measurements (not workouts, water, coach chats, health app data or photos: the subtitle and
 * Privacy §8 say so). Written to a cache file and handed to the share sheet (a download on the web
 * preview). Errors show in the row's subtitle.
 * Premium only (2026-12-01, user): free users still see the row, with a "Premium" pill, and a tap
 * opens the Premium screen (the API answers 402 for them too).
 */
export function ExportRow() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const premium = usePremium();
  const locked = premium.locked("data_export");

  async function exportCsv() {
    if (busy) return;
    if (locked) return openPremiumScreen("locked_export");
    setBusy(true);
    setError(null);
    try {
      const csv = await apiText("/api/export");
      if (Platform.OS === "web") {
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
        Object.assign(document.createElement("a"), { href: url, download: "fitr8-export.csv" }).click();
        return;
      }
      const file = new File(Paths.cache, "fitr8-export.csv");
      if (file.exists) file.delete();
      file.create();
      file.write(csv);
      await Sharing.shareAsync(file.uri, {
        mimeType: "text/csv",
        UTI: "public.comma-separated-values-text",
        dialogTitle: "Export FITR8 data",
      });
    } catch (e) {
      if (handlePremiumError(e)) return;
      setError(errorMessage(e, "Couldn't export. Try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <MenuRow
      icon={Download}
      title="Export my data"
      subtitle={busy ? "Preparing…" : (error ?? "Meals, weigh-ins and measurements (CSV)")}
      trailing={locked ? <StatusPill label="Premium" icon={Crown} /> : undefined}
      onPress={exportCsv}
    />
  );
}
