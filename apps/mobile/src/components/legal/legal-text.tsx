import { legalInline, type LegalBlock } from "@fitr8/contracts";
import { router } from "expo-router";
import { Linking, View } from "react-native";
import { Text } from "@/components/ui";
import { radius, useColors } from "@/lib/theme";

/** Where a legal link goes: another legal page in the app, /contact on the website, or mail/web. */
function follow(href: string) {
  if (href === "/privacy" || href === "/terms" || href === "/community-guidelines") {
    router.push(`/legal${href}`);
    return;
  }
  const url = href.startsWith("/") ? `https://www.fitr8.com${href}` : href;
  void Linking.openURL(url).catch(() => {});
}

/**
 * Markup text (`[label](href)`, `**bold**`) as nested Text runs. Links are tappable nested Text
 * WITHOUT `accessibilityRole="link"` (2026-12-01, legal pages crashing on iOS): on the new
 * architecture iOS builds an accessibility element per nested link (RCTParagraphComponent
 * accessibility provider), a known crash path; the paragraph lists its links for screen readers
 * through `accessibilityHint` instead.
 */
function Inline({ text }: { text: string }) {
  const c = useColors();
  return (
    <>
      {legalInline(text).map((run, i) =>
        run.href ? (
          <Text
            key={i}
            variant="bodySm"
            weight={600}
            color={c.brandText}
            onPress={() => follow(run.href!)}
            suppressHighlighting
          >
            {run.text}
          </Text>
        ) : run.bold ? (
          <Text key={i} variant="bodySm" weight={600} color={c.ink}>
            {run.text}
          </Text>
        ) : (
          run.text
        ),
      )}
    </>
  );
}

/** "Links: Privacy Policy, email us" for screen readers, or undefined without links. */
function linkHint(text: string): string | undefined {
  const labels = legalInline(text).flatMap((r) => (r.href ? [r.text] : []));
  return labels.length ? `Links: ${labels.join(", ")}` : undefined;
}

/** One block of a legal section: paragraph, sub-heading, bulleted list or highlighted note. */
export function LegalBlockView({ block }: { block: LegalBlock }) {
  const c = useColors();
  if (typeof block === "string")
    return (
      <Text variant="bodySm" color={c.ink2} accessibilityHint={linkHint(block)}>
        <Inline text={block} />
      </Text>
    );
  if ("h" in block)
    return (
      <Text variant="bodyStrong" style={{ marginTop: 4 }}>
        {block.h}
      </Text>
    );
  if ("note" in block)
    return (
      <View style={{ backgroundColor: c.brandSoft, borderRadius: radius.box, padding: 14 }}>
        <Text variant="bodySm" color={c.ink} accessibilityHint={linkHint(block.note)}>
          <Inline text={block.note} />
        </Text>
      </View>
    );
  return (
    <View style={{ gap: 8 }}>
      {block.list.map((item) => (
        <View key={item} style={{ flexDirection: "row", gap: 10 }}>
          <Text variant="bodySm" color={c.ink3}>
            •
          </Text>
          <Text variant="bodySm" color={c.ink2} style={{ flex: 1 }} accessibilityHint={linkHint(item)}>
            <Inline text={item} />
          </Text>
        </View>
      ))}
    </View>
  );
}
