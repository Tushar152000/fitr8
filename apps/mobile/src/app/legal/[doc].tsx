import { inAppLegalDoc, isLegalDocId, LEGAL_DOCS } from "@fitr8/contracts";
import { Redirect, useLocalSearchParams, type ErrorBoundaryProps } from "expo-router";
import { View } from "react-native";
import { LegalBlockView } from "@/components/legal/legal-text";
import { Button, Card, PageHeader, Screen, Text } from "@/components/ui";
import { radius, useColors } from "@/lib/theme";

/**
 * /legal/privacy, /legal/terms, /legal/community-guidelines: the same text as the website's pages
 * (@fitr8/contracts `legal.ts`), native, so it reads well offline-first and in dark mode. No share
 * button (2026-12-02, user: "remove the share button in the app", as on the website). Open signed
 * in or out (Settings → Privacy & data, the sign-in sheet).
 */
export default function LegalScreen() {
  const c = useColors();
  const { doc: id } = useLocalSearchParams<{ doc: string }>();
  if (!isLegalDocId(id)) return <Redirect href="/" />;
  // In the app the Terms don't say where Premium is sold (store rules; `inAppLegalDoc`).
  const doc = inAppLegalDoc(LEGAL_DOCS[id]);

  return (
    <Screen>
      <View style={{ gap: 12 }}>
        <PageHeader title={doc.title} eyebrow="Legal" />
        <Text variant="labelMedium" color={c.ink3}>
          Last updated {doc.updated}
        </Text>
        <Text variant="bodySm" color={c.ink2}>
          {doc.intro}
        </Text>
      </View>

      <Card style={{ gap: 10, padding: 18, borderRadius: radius.card }}>
        <Text variant="heading3">In short</Text>
        {doc.summary.map((line) => (
          <View key={line} style={{ flexDirection: "row", gap: 10 }}>
            <Text variant="bodySm" color={c.brandText} weight={600}>
              ✓
            </Text>
            <Text variant="bodySm" color={c.ink2} style={{ flex: 1 }}>
              {line}
            </Text>
          </View>
        ))}
      </Card>

      {doc.sections.map((s) => (
        <View key={s.id} style={{ gap: 10 }}>
          <Text variant="heading3" accessibilityRole="header">
            {s.title}
          </Text>
          {s.blocks.map((b, i) => (
            <LegalBlockView key={i} block={b} />
          ))}
        </View>
      ))}
    </Screen>
  );
}

/**
 * If the page ever fails to render (2026-12-01: reported crashing on iOS): try again. No link to the
 * website (2026-12-02): its menu shows Premium prices, and the app must not point to where Premium is
 * sold (App Store 3.1.1 / 3.1.3, Play payments policy).
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const c = useColors();
  const { doc: id } = useLocalSearchParams<{ doc: string }>();
  const doc = isLegalDocId(id) ? LEGAL_DOCS[id] : LEGAL_DOCS.privacy;
  return (
    <Screen>
      <PageHeader title={doc.title} eyebrow="Legal" />
      <Text variant="bodySm" color={c.ink2}>
        This page didn&apos;t load. Please try again.
      </Text>
      <Button onPress={() => void retry()}>Try again</Button>
    </Screen>
  );
}
