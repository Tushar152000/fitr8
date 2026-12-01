import type { HealthSummaryDto } from "@fitr8/contracts";
import { useState } from "react";
import { View, type GestureResponderEvent } from "react-native";
import { Text } from "@/components/ui";
import { formatInt } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { localYmd } from "@/lib/meal-param";
import { makeStyles, radius, useColors } from "@/lib/theme";
import { weekdayLetter } from "@/lib/training";

const CHART_H = 130;
/** Weekday letters under the bars. */
const LABEL_H = 22;
/** The bars' area, with headroom at the top so the bubble never covers the tallest bar. */
const BAR_H = CHART_H - LABEL_H;
const HEADROOM = 40;
const BUBBLE_W = 104;

/** "Today", "Yesterday" or "Mon, 24 Nov". */
function dayName(ymd: string) {
  const today = localYmd();
  const y = new Date(Date.parse(`${today}T00:00:00`) - 86_400_000);
  const yesterday = localYmd(y);
  if (ymd === today) return "Today";
  if (ymd === yesterday) return "Yesterday";
  return new Date(`${ymd}T00:00:00`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
}

/** The week's daily average steps over the days that have a count; null with none. */
export function weekAverage(steps: NonNullable<HealthSummaryDto["steps"]>): number | null {
  const counted = steps.week.filter((d) => d.count != null);
  return counted.length ? Math.round(counted.reduce((t, d) => t + (d.count ?? 0), 0) / counted.length) : null;
}

/**
 * Steps this week as bars, read like Instagram's activity chart (user request 2026-11-30): touch or
 * drag across the bars and a bubble over the touched day shows its steps and date (that bar goes
 * ink, the rest dim, a light tick on each new day); tap the same bar again to clear. With nothing
 * touched the header shows the daily average. Days at the goal are green; a faint line marks the
 * goal.
 */
export function StepsWeekChart({ steps }: { steps: NonNullable<HealthSummaryDto["steps"]> }) {
  const c = useColors();
  const styles = useStyles();
  const [width, setWidth] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const days = steps.week;
  const max = Math.max(steps.goal, ...days.map((d) => d.count ?? 0), 1);
  const average = weekAverage(steps);
  const slot = width / Math.max(1, days.length);

  const indexAt = (e: GestureResponderEvent) =>
    Math.max(0, Math.min(days.length - 1, Math.floor(e.nativeEvent.locationX / Math.max(1, slot))));
  const pick = (i: number) => {
    if (i !== sel) haptic.select();
    setSel(i);
  };

  const chosen = sel != null ? days[sel] : undefined;
  const bubbleLeft = sel != null ? Math.max(0, Math.min(width - BUBBLE_W, slot * sel + slot / 2 - BUBBLE_W / 2)) : 0;
  const barHeight = (count: number | null) => Math.max(3, ((count ?? 0) / max) * (BAR_H - HEADROOM));

  return (
    <View style={{ gap: 12 }}>
      <View>
        <Text variant="labelMedium" color={c.ink2}>
          {chosen ? dayName(chosen.date) : "Daily average"}
        </Text>
        <Text weight={700} size={24} tabular style={{ letterSpacing: -0.4 }}>
          {chosen
            ? chosen.count != null
              ? formatInt(chosen.count)
              : "No data"
            : average != null
              ? formatInt(average)
              : "–"}
          <Text weight={500} size={14} color={c.ink2}>
            {" "}
            steps
          </Text>
        </Text>
      </View>

      <View
        style={{ height: CHART_H }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`Steps this week. Daily average ${average != null ? formatInt(average) : "unknown"}`}
        accessibilityValue={chosen ? { text: `${dayName(chosen.date)}: ${chosen.count ?? "no"} steps` } : undefined}
        accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
        onAccessibilityAction={(e) => {
          const next = (sel ?? -1) + (e.nativeEvent.actionName === "increment" ? 1 : -1);
          setSel(Math.max(0, Math.min(days.length - 1, next)));
        }}
        // Touch and drag to read each day; the page doesn't scroll while scrubbing.
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          const i = indexAt(e);
          if (i === sel) setSel(null);
          else pick(i);
        }}
        onResponderMove={(e) => pick(indexAt(e))}
      >
        {/* Goal line */}
        <View style={[styles.goal, { top: BAR_H - barHeight(steps.goal) }]} pointerEvents="none" />

        <View style={styles.bars} pointerEvents="none">
          {days.map((d, i) => {
            const atGoal = (d.count ?? 0) >= steps.goal;
            const base = atGoal ? c.protein : c.lineStrong;
            return (
              <View key={d.date} style={styles.col}>
                <View style={{ flex: 1, width: "100%", alignItems: "center", justifyContent: "flex-end" }}>
                  <View
                    style={{
                      width: "62%",
                      height: barHeight(d.count),
                      borderRadius: 6,
                      backgroundColor: sel === i ? c.ink : base,
                      opacity: sel == null || sel === i ? 1 : 0.4,
                    }}
                  />
                </View>
                <View style={{ height: LABEL_H, justifyContent: "flex-end" }}>
                  <Text variant="captionStrong" color={sel === i ? c.ink : c.ink2}>
                    {weekdayLetter(d.date)}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>

        {chosen && (
          <View style={[styles.bubble, { left: bubbleLeft }]} pointerEvents="none">
            <Text variant="captionStrong" color={c.surface} tabular numberOfLines={1}>
              {chosen.count != null ? formatInt(chosen.count) : "No data"}
            </Text>
            <Text variant="caption" color={c.surface} numberOfLines={1} style={{ opacity: 0.75 }}>
              {dayName(chosen.date)}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  bars: { flexDirection: "row", height: "100%" },
  col: { flex: 1, alignItems: "center" },
  goal: {
    position: "absolute",
    left: 0,
    right: 0,
    height: 0,
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: c.lineStrong,
  },
  bubble: {
    position: "absolute",
    top: 0,
    width: BUBBLE_W,
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: radius.tile,
    backgroundColor: c.ink,
    alignItems: "center",
  },
}));
