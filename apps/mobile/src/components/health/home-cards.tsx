import type { HealthSummaryDto, RecoveryLevel } from "@fitr8/contracts";
import { CalendarDays, ChevronRight, Footprints, Moon } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Sheet } from "@/components/sheet";
import { PressableScale, Text } from "@/components/ui";
import { formatInt } from "@/lib/format";
import { makeStyles, radius, useColors, useScheme } from "@/lib/theme";
import { HealthMetrics, RECOVERY_LABEL, sleepText } from "./metrics";
import { StepsWeekChart, weekAverage } from "./steps-week-chart";

/**
 * Home's health cards (user request 2026-11-30): `RecoveryCard` sits beside Hydration (same height;
 * its character is a still half-ring gauge filled to the score in the level's colour), and
 * `StepsCard` is one full-width block under that pair (Steps today with its goal bar | this week's
 * daily average; 2026-12-01 it replaced Sleep there). Either card opens all six numbers, last
 * night's sleep (stages and times) and the week's steps (`HealthSheet`).
 * Deliberately calm: no looping or count-up animation (user, 2026-11-30: the heartbeat line and
 * the small animations were too much). `sample` tags them "Sample data" (development preview only).
 */

/** Hydration and Recovery are at least this tall and stretch to the taller one. */
export const PAIR_MIN_HEIGHT = 200;
const GAUGE_STROKE = 10;

/** The recovery level's colour: olive (lime in dark) when ready, amber to take it steady, violet to recover. Never red. */
function useLevelColor(level: RecoveryLevel | null) {
  const c = useColors();
  const dark = useScheme() === "dark";
  if (level === "steady") return c.caution;
  if (level === "recover") return c.macroFat;
  return dark ? c.highlight : c.brand;
}

// ── Recovery ──────────────────────────────────────────────────────────────

/** A half ring (left → over the top → right), `fraction` of it filled. */
function Gauge({ width, fraction, color, track }: { width: number; fraction: number; color: string; track: string }) {
  const r = (width - GAUGE_STROKE) / 2;
  const cx = width / 2;
  const cy = r + GAUGE_STROKE / 2;
  const height = cy + GAUGE_STROKE / 2;
  const f = Math.max(0, Math.min(1, fraction));
  const point = (t: number) => {
    const a = Math.PI - Math.PI * t;
    return `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy - r * Math.sin(a)).toFixed(2)}`;
  };
  const arc = (t: number) => `M ${point(0)} A ${r} ${r} 0 0 1 ${point(t)}`;
  return (
    <Svg width={width} height={height}>
      <Path d={arc(1)} stroke={track} strokeWidth={GAUGE_STROKE} strokeLinecap="round" fill="none" />
      {f > 0 && <Path d={arc(f)} stroke={color} strokeWidth={GAUGE_STROKE} strokeLinecap="round" fill="none" />}
    </Svg>
  );
}

/** Recovery beside Hydration: the gauge with the score in it, then the level ("Ready to train") in its colour. */
export function RecoveryCard({ s, source, sample }: { s: HealthSummaryDto; source: string; sample?: boolean }) {
  const c = useColors();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(0);
  const recovery = s.recovery;
  const color = useLevelColor(recovery?.level ?? null);
  const gaugeW = Math.min(width, 150);

  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={
          recovery
            ? `Recovery ${recovery.score} of 100, ${RECOVERY_LABEL[recovery.level]}. Open all health numbers`
            : "Recovery, no data yet. Open all health numbers"
        }
        onPress={() => setOpen(true)}
        style={[styles.card, styles.pair]}
      >
        <View style={styles.head}>
          <View style={[styles.dot, { backgroundColor: color }]} />
          <Text variant="labelMedium" color={c.ink2} style={{ flex: 1 }} numberOfLines={1}>
            Recovery
          </Text>
          <ChevronRight size={16} color={c.ink2} />
        </View>

        <View style={{ alignItems: "center" }} onLayout={(e) => setWidth(Math.round(e.nativeEvent.layout.width))}>
          {gaugeW > 0 && (
            <View>
              <Gauge width={gaugeW} fraction={(recovery?.score ?? 0) / 100} color={color} track={c.track} />
              <View style={styles.score}>
                <Text weight={700} size={30} tabular style={{ letterSpacing: -0.6 }}>
                  {recovery ? recovery.score : "–"}
                </Text>
              </View>
            </View>
          )}
        </View>

        <View style={{ alignItems: "center" }}>
          <Text variant="labelStrong" color={recovery ? color : c.ink2} numberOfLines={1}>
            {recovery ? RECOVERY_LABEL[recovery.level] : "No data yet"}
          </Text>
          <Text variant="caption" color={c.ink3}>
            {sample ? "Sample data" : "out of 100"}
          </Text>
        </View>
      </PressableScale>
      <HealthSheet s={s} source={source} sample={sample} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

// ── Steps and sleep ───────────────────────────────────────────────────────

/** "11:10 pm" */
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).replace(/\s?([ap])m/i, " $1m");

/**
 * Steps today | this week's daily average, one full-width block under Hydration and Recovery
 * (2026-12-01, user: the week's daily average replaces Sleep on Home; sleep lives in the sheet).
 */
export function StepsCard({ s, source, sample }: { s: HealthSummaryDto; source: string; sample?: boolean }) {
  const c = useColors();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const accent = useLevelColor(null);
  const steps = s.steps;
  const share = (n: number) => (steps && steps.goal > 0 ? Math.min(1, n / steps.goal) : 0);
  const pct = steps ? share(steps.count) : 0;
  const average = steps ? weekAverage(steps) : null;
  const avgPct = average != null ? share(average) : 0;
  const empty = sample ? "Sample data" : "No data yet";

  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`Steps today ${steps ? formatInt(steps.count) : "no data"}. Daily average this week ${average != null ? formatInt(average) : "no data"}. Open all health numbers`}
        onPress={() => setOpen(true)}
        style={[styles.card, styles.split]}
      >
        <View style={styles.half}>
          <View style={styles.head}>
            <Footprints size={14} color={c.ink2} strokeWidth={2} />
            <Text variant="labelMedium" color={c.ink2}>
              Steps today
            </Text>
          </View>
          <Text weight={700} size={22} tabular numberOfLines={1} style={{ letterSpacing: -0.4 }}>
            {steps ? formatInt(steps.count) : "–"}
          </Text>
          <View style={styles.track}>
            <View style={[styles.fill, { backgroundColor: accent, width: `${pct * 100}%` }]} />
          </View>
          <Text variant="caption" color={c.ink2} tabular numberOfLines={1}>
            {steps ? `${Math.round(pct * 100)}% of ${formatInt(steps.goal)}` : empty}
          </Text>
        </View>

        <View style={styles.divider} />

        <View style={styles.half}>
          <View style={styles.head}>
            <CalendarDays size={14} color={c.ink2} strokeWidth={2} />
            <Text variant="labelMedium" color={c.ink2} style={{ flex: 1 }} numberOfLines={1}>
              This week
            </Text>
            <ChevronRight size={16} color={c.ink2} />
          </View>
          <Text weight={700} size={22} tabular numberOfLines={1} style={{ letterSpacing: -0.4 }}>
            {average != null ? formatInt(average) : "–"}
          </Text>
          <View style={styles.track}>
            <View style={[styles.fill, { backgroundColor: c.ink, width: `${avgPct * 100}%` }]} />
          </View>
          <Text variant="caption" color={c.ink2} tabular numberOfLines={1}>
            {average != null ? "Daily average" : empty}
          </Text>
        </View>
      </PressableScale>
      <HealthSheet s={s} source={source} sample={sample} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** Last night's sleep in the health sheet: time asleep, the stages as one bar, bed and wake times. */
function SleepDetail({ sleep }: { sleep: NonNullable<HealthSummaryDto["sleep"]> }) {
  const c = useColors();
  const styles = useStyles();
  const stages = [
    { label: "Deep", m: sleep.deepMinutes, color: c.ink },
    { label: "REM", m: sleep.remMinutes, color: c.macroFat },
    { label: "Light", m: sleep.lightMinutes, color: c.macroCarbs },
    { label: "Awake", m: sleep.awakeMinutes, color: c.lineStrong },
  ].filter((x) => x.m > 0);
  const total = stages.reduce((t, x) => t + x.m, 0);
  return (
    <View style={{ gap: 8 }}>
      <View style={styles.head}>
        <Moon size={16} color={c.ink2} strokeWidth={2} />
        <Text variant="heading3" style={{ flex: 1 }}>
          Last night&apos;s sleep
        </Text>
        <Text variant="caption" color={c.ink2} tabular>
          {`${clock(sleep.start)} – ${clock(sleep.end)}`}
        </Text>
      </View>
      <Text weight={700} size={22} tabular style={{ letterSpacing: -0.4 }}>
        {sleepText(sleep.asleepMinutes)}
      </Text>
      {total > 0 && (
        <>
          <View style={[styles.track, { flexDirection: "row", gap: stages.length > 1 ? 2 : 0 }]}>
            {stages.map((x) => (
              <View key={x.label} style={{ flex: x.m / total, backgroundColor: x.color, borderRadius: 2 }} />
            ))}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 14, rowGap: 4 }}>
            {stages.map((x) => (
              <View key={x.label} style={styles.head}>
                <View style={[styles.dot, { backgroundColor: x.color }]} />
                <Text variant="caption" color={c.ink2} tabular>
                  {`${x.label} ${sleepText(x.m)}`}
                </Text>
              </View>
            ))}
          </View>
        </>
      )}
    </View>
  );
}

// ── Shared ────────────────────────────────────────────────────────────────

/** All six numbers (steps, heart rate, BMI, SpO2, sleep, recovery), last night's sleep in detail and the week's steps. */
function HealthSheet({
  s,
  source,
  sample,
  open,
  onClose,
}: {
  s: HealthSummaryDto;
  source: string;
  sample?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const c = useColors();
  return (
    <Sheet open={open} onClose={onClose} title="Today's health" subtitle={`From ${source}`}>
      <View style={{ paddingBottom: 8, gap: 20 }}>
        <HealthMetrics s={s} />
        {s.sleep && <SleepDetail sleep={s.sleep} />}
        {s.steps && (
          <View style={{ gap: 8 }}>
            <Text variant="heading3">Steps this week</Text>
            <StepsWeekChart steps={s.steps} />
          </View>
        )}
      </View>
      {sample && (
        <Text variant="caption" color={c.ink3} center style={{ marginTop: 8 }}>
          Sample numbers for previewing the design. Connect {source} to see yours.
        </Text>
      )}
    </Sheet>
  );
}

const useStyles = makeStyles((c, shadows) => ({
  card: {
    padding: 16,
    borderRadius: radius.card,
    backgroundColor: c.surface,
    ...shadows.card,
    // Dark mode: a faint edge so the card doesn't vanish on the black page (as Hydration).
    borderWidth: 0.5,
    borderColor: c.panelLine,
  },
  pair: { flex: 1, minHeight: PAIR_MIN_HEIGHT, justifyContent: "space-between" },
  split: { flexDirection: "row", gap: 16 },
  half: { flex: 1, gap: 6 },
  divider: { width: 1, backgroundColor: c.line },
  head: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  // The score sits in the gauge's bowl, resting on its baseline.
  score: { position: "absolute", left: 0, right: 0, bottom: -4, alignItems: "center" },
  track: { height: 6, borderRadius: 3, overflow: "hidden", backgroundColor: c.track, marginTop: 2 },
  fill: { height: 6, borderRadius: 3 },
}));
