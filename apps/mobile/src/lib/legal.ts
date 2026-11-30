import { LEGAL_DOCS, legalUrl, type LegalDocId } from "@fitr8/contracts";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";

/** A legal page as a native screen (/legal/<id>): Settings → Privacy & data. */
export const showLegal = (id: LegalDocId) => router.push(`/legal/${id}`);

/**
 * A legal page in the in-app browser, for places that are themselves a sheet or modal (sign-in,
 * paywall), where a pushed screen would open underneath. Same text as `showLegal`.
 */
export const openLegal = (id: LegalDocId) => WebBrowser.openBrowserAsync(legalUrl(LEGAL_DOCS[id]));
