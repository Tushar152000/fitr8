import { LEGAL_DOCS, legalUrl, type LegalDocId } from "@fitr8/contracts";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Linking, Platform } from "react-native";

/** A legal page as a native screen (/legal/<id>): Settings → Privacy & data. */
export const showLegal = (id: LegalDocId) => router.push(`/legal/${id}`);

/**
 * A legal page in the browser, for places that are themselves a sheet or modal (sign-in, paywall),
 * where a pushed screen would open underneath. Same text as `showLegal`. Android: the in-app
 * browser; iOS: Safari (see below).
 */
export async function openLegal(id: LegalDocId): Promise<void> {
  const url = legalUrl(LEGAL_DOCS[id]);
  // iOS (2026-12-01, "app shuts down on click"): presenting the in-app Safari view over an open
  // sheet or modal screen can bring the app down, so iPhone opens the page in Safari itself.
  if (Platform.OS === "ios") {
    await Linking.openURL(url).catch(() => {});
    return;
  }
  try {
    await WebBrowser.openBrowserAsync(url);
  } catch {
    // iOS refuses a second browser, or can't present over the sheet: open Safari instead.
    await Linking.openURL(url).catch(() => {});
  }
}
