import { useQuery } from "@tanstack/react-query";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import { Crown } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import { Avatar, MovingGradient, PressableScale, Text } from "@/components/ui";
import { PRIMARY_PILL } from "@/lib/gradients";
import { openPaywall } from "@/lib/premium";
import { dailyQuote, quoteRuns } from "@/lib/daily-quote";
import { isPersonalBest, streakAtRisk, streakQuery } from "@/lib/streak";
import { makeStyles, useColors } from "@/lib/theme";
import type { Me } from "@/lib/types";
import { StreakCelebration } from "./streak-celebration";
import { StreakFlame } from "./streak-flame";
import { StreakSheet } from "./streak-sheet";

/**
 * Figma "Profile header" (Home): avatar (→ Profile) with a crown badge for Premium users, "Go Premium"
 * for free users, and the streak on the right (→ streak sheet): just the flame and the count (user
 * request 2026-11-30: no "day streak" text, week dots or pill). Between them, today's short fitness
 * line (`lib/daily-quote.ts`), centred, upright with the one key word in italics, up to two lines; it only shows when it has at least
 * QUOTE_MIN_WIDTH, so narrow phones (and free users' "Go Premium" pill) are never squeezed. No date
 * or greeting.
 */
export function HomeHeader({ me }: { me: Pick<Me, "name" | "image" | "plan"> }) {
  const c = useColors();
  const styles = useStyles();
  const [sheet, setSheet] = useState(false);
  const streak = useQuery(streakQuery);
  const premium = me.plan === "PRO";
  const count = streak.data?.current;
  // After 8 pm with nothing logged today, the flame dims (evening nudge).
  const atRisk = streak.data ? streakAtRisk(streak.data) : false;
  const quote = useMemo(() => quoteRuns(dailyQuote()), []);
  // The room left between the avatar group and the streak; too narrow → no quote.
  const [room, setRoom] = useState(0);

  return (
    <View style={styles.header}>
      <View style={styles.left}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={premium ? "Profile and settings. FITR8 Premium" : "Profile and settings"}
          onPress={() => router.push("/profile")}
          hitSlop={6}
        >
          <View>
            {/* An even ring in the page's surface colour (white in light, dark grey in dark). */}
            <View style={styles.ring}>
              <Avatar name={me.name} image={me.image} variant="primary" size={48} />
            </View>
            {/* Premium: a crown badge on the photo instead of a text pill. */}
            {premium && (
              <LinearGradient {...PRIMARY_PILL} style={styles.crown}>
                <Crown size={11} color={c.highlight} strokeWidth={2.4} fill={c.highlight} />
              </LinearGradient>
            )}
          </View>
        </PressableScale>
        {!premium && (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Go Premium"
            onPress={() => openPaywall("home_header")}
            style={styles.premium}
          >
            <View style={styles.premiumFill}>
              <MovingGradient />
              <View>
                <Crown size={14} color={c.highlight} fill={c.highlight} strokeWidth={2.2} />
              </View>
              <Text variant="labelStrong" color={c.white}>
                Go Premium
              </Text>
            </View>
          </PressableScale>
        )}
      </View>
      <View style={styles.quote} onLayout={(e) => setRoom(e.nativeEvent.layout.width)}>
        {room >= QUOTE_MIN_WIDTH && (
          <Text
            variant="caption"
            color={c.ink2}
            center
            numberOfLines={2}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={{ lineHeight: 15 }}
          >
            {quote.map((r, i) =>
              r.em ? (
                <Text key={i} variant="captionStrong" color={c.ink} style={{ fontStyle: "italic", lineHeight: 15 }}>
                  {r.text}
                </Text>
              ) : (
                r.text
              ),
            )}
          </Text>
        )}
      </View>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={
          count == null ? "Streak" : count === 0 ? "No streak yet. Open streak" : `${streakLabel(count)}. Open streak`
        }
        onPress={() => setSheet(true)}
        hitSlop={8}
        style={styles.streak}
      >
        <View style={atRisk ? { opacity: 0.5 } : undefined}>
          <StreakFlame
            size={26}
            lit={(count ?? 0) > 0 && !atRisk}
            best={!atRisk && streak.data ? isPersonalBest(streak.data) : false}
          />
        </View>
        <Text variant="heading2" tabular>
          {count ?? "–"}
        </Text>
      </PressableScale>
      <StreakSheet open={sheet} onClose={() => setSheet(false)} />
      <StreakCelebration />
    </View>
  );
}

const useStyles = makeStyles((c, shadows) => ({
  header: { flexDirection: "row", alignItems: "center", gap: 10 },
  left: { flexDirection: "row", alignItems: "center", gap: 10, flexShrink: 0 },
  // Takes whatever space is left between the avatar group and the streak.
  quote: { flex: 1, minWidth: 0, alignItems: "center", justifyContent: "center" },
  ring: { width: 52, height: 52, borderRadius: 26, padding: 2, backgroundColor: c.surface, ...shadows.card },
  // Sits on the avatar's top-right edge, tilted like a crown worn at an angle.
  crown: {
    position: "absolute",
    top: -5,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: c.surface,
    alignItems: "center",
    justifyContent: "center",
    transform: [{ rotate: "18deg" }],
  },
  premium: { borderRadius: 100, overflow: "hidden" },
  // 40 px tall: sits balanced next to the 52 px avatar ring.
  premiumFill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    height: 40,
    paddingLeft: 12,
    paddingRight: 16,
    borderRadius: 100,
  },
  // Flame + count, no pill (2026-11-30); at least 44 tall for the tap.
  streak: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 44, paddingHorizontal: 4 },
}));

/** Below this width the quote would wrap to three lines or be cut: hide it instead. */
const QUOTE_MIN_WIDTH = 96;

/** "1 day streak", "5 day streak" (spoken label). */
const streakLabel = (n: number) => `${n} day streak`;
