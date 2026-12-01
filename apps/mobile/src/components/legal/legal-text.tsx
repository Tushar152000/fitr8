import { legalInline, type LegalBlock } from "@fitr8/contracts";
import { router } from "expo-router";
import { ExternalLink } from "lucide-react-native";
import { Linking, Pressable, View } from "react-native";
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
 * Markup text (`[label](href)`, `**bold**`) as nested Text runs. Nothing inside a paragraph is
 * pressable (2026-12-02, legal pages still closed the app on iPhone and Android): tappable Text
 * nested in Text is the one unusual native construct these pages had (the 2026-12-01 fix only
 * dropped its accessibility role). Link words are highlighted in place and the paragraph's links
 * are real buttons under it (`LinkRow`).
 */
function Inline({ text }: { text: string }) {
  const c = useColors();
  return (
    <>
      {legalInline(text).map((run, i) =>
        run.href ? (
          <Text key={i} variant="bodySm" weight={600} color={c.brandText}>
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

/** The links in `text`, deduplicated by target. */
function linksIn(text: string): { text: string; href: string }[] {
  const seen = new Set<string>();
  const out: { text: string; href: string }[] = [];
  for (const run of legalInline(text)) {
    if (!run.href || seen.has(run.href)) continue;
    seen.add(run.href);
    out.push({ text: run.text, href: run.href });
  }
  return out;
}

/** A paragraph's links as plain buttons under it (none: renders nothing). */
function LinkRow({ text }: { text: string }) {
  const c = useColors();
  const links = linksIn(text);
  if (!links.length) return null;
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {links.map((l) => (
        <Pressable
          key={l.href}
          accessibilityRole="link"
          accessibilityLabel={l.text}
          onPress={() => follow(l.href)}
          hitSlop={6}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 12,
            paddingVertical: 7,
            borderRadius: 100,
            backgroundColor: pressed ? c.sunken : c.surface,
          })}
        >
          <Text variant="labelStrong" color={c.brandText} numberOfLines={1}>
            {l.text}
          </Text>
          <ExternalLink size={13} color={c.brandText} strokeWidth={2.2} />
        </Pressable>
      ))}
    </View>
  );
}

/** A run of markup text plus its link buttons. */
function Para({ text, color }: { text: string; color: string }) {
  return (
    <View style={{ gap: 8 }}>
      <Text variant="bodySm" color={color}>
        <Inline text={text} />
      </Text>
      <LinkRow text={text} />
    </View>
  );
}

/** One block of a legal section: paragraph, sub-heading, bulleted list or highlighted note. */
export function LegalBlockView({ block }: { block: LegalBlock }) {
  const c = useColors();
  if (typeof block === "string") return <Para text={block} color={c.ink2} />;
  if ("h" in block)
    return (
      <Text variant="bodyStrong" style={{ marginTop: 4 }}>
        {block.h}
      </Text>
    );
  if ("note" in block)
    return (
      <View style={{ backgroundColor: c.brandSoft, borderRadius: radius.box, padding: 14 }}>
        <Para text={block.note} color={c.ink} />
      </View>
    );
  return (
    <View style={{ gap: 8 }}>
      {block.list.map((item, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 10 }}>
          <Text variant="bodySm" color={c.ink3}>
            •
          </Text>
          <View style={{ flex: 1 }}>
            <Para text={item} color={c.ink2} />
          </View>
        </View>
      ))}
    </View>
  );
}
