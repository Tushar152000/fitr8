import type { LegalDocId } from "@fitr8/contracts";
import { router } from "expo-router";

/**
 * A legal page as a native screen (/legal/<id>), signed in or out: Settings → Privacy & data and the
 * sign-in sheet. Never the website (2026-12-02): its menu shows Premium and its prices, and the app
 * must not point to where Premium is sold (App Store 3.1.1 / 3.1.3, Play payments policy).
 */
export const showLegal = (id: LegalDocId) => router.push(`/legal/${id}`);
