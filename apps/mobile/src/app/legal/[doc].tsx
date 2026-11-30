import { isLegalDocId, LEGAL_DOCS, legalUrl } from "@fitr8/contracts";
import { Redirect, useLocalSearchParams } from "expo-router";
import { Share2 } from "lucide-react-native";
import { Share, View } from "react-native";
import { LegalBlockView } from "@/components/legal/legal-text";
import { Card, IconButton, PageHeader, Screen, Text } from "@/components/ui";
import { radius, useColors } from "@/lib/theme";

/**
 * /legal/privacy, /legal/terms, /legal/community-guidelines: the same text as the website's pages
 * (@fitr8/contracts `legal.ts`), native, so it reads well offline-first and in dark mode. Share
 * (top right) sends the public link (https://www.fitr8.com/<page>). Open signed in or out
 * (Settings → Privacy & data, the sign-in sheet, the paywall).
 */
export default function LegalScreen() {
  const c = useColors();
  const { doc: id } = useLocalSearchParams<{ doc: string }>();
  if (!isLegalDocId(id)) return <Redirect href="/" />;
  const doc = LEGAL_DOCS[id];

  const share = () => {
    const url = legalUrl(doc);
    // iOS shows `url` as the link; Android only reads `message`, so the link goes there too.
    void Share.share({ title: `${doc.title} · FITR8`, message: `${doc.title} · FITR8\n${url}`, url }).catch(() => {});
  };

  return (
    <Screen>
      <View style={{ gap: 12 }}>
        <PageHeader
          title={doc.title}
          eyebrow="Legal"
          trailing={
            <IconButton label="Share" onPress={share} icon={<Share2 size={20} color={c.ink} strokeWidth={2} />} />
          }
        />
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
