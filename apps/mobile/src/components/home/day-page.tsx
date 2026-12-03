import { useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import { ChevronRight, UtensilsCrossed } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { PAIR_MIN_HEIGHT, RecoveryCard, StepsCard } from "@/components/health/home-cards";
import { HealthConnectPrompt, useHealthToday } from "@/components/health/today-card";
import { QueryError } from "@/components/query-error";
import { TodaySkeleton } from "@/components/skeletons";
import { Card, FadeIn, InsightCard, Skeleton, Text } from "@/components/ui";
import { WorkoutUnlockBanner } from "@/components/workout/unlock-banner";
import { canLogOn, dayLabel, recentDays } from "@/lib/meal-param";
import { dayQueryFor, progressQuery } from "@/lib/queries";
import { makeStyles, radius, useColors } from "@/lib/theme";
import type { Day } from "@/lib/types";
import { CalorieCard } from "./calorie-card";
import { HydrationCard } from "./hydration-card";
import { WeightCard } from "./weight-card";

/**
 * One page of Home's day strip. Each page fetches its own day, so neighbours are loaded before
 * they're swiped in; a page still loading shows the day skeleton in place, then fades in.
 */
export function DayPage({ date, isToday, current }: { date: string; isToday: boolean; current: boolean }) {
  const day = useQuery(dayQueryFor(isToday ? null : date));
  if (day.isPending) return <TodaySkeleton />;
  if (day.isError) {
    return current ? <QueryError error={day.error} onRetry={() => day.refetch()} /> : <TodaySkeleton />;
  }
  return (
    <FadeIn>
      <DayContent day={day.data} pastDay={isToday ? null : date} current={current} />
    </FadeIn>
  );
}

function DayContent({ day, pastDay, current }: { day: Day; pastDay: string | null; current: boolean }) {
  const c = useColors();
  const target = day.target;
  const over = target ? day.eaten.kcal - target.kcal : 0;
  const positiveNote =
    target && day.eaten.proteinG >= target.proteinG
      ? `You still hit your protein (${Math.round(day.eaten.proteinG)} g) — that's what matters most. Tomorrow resets.`
      : day.streak > 1
        ? `You've logged ${day.streak} days in a row. One day over doesn't undo that. Tomorrow resets.`
        : "Logging it honestly is the hard part, and you did it. Tomorrow resets.";

  return (
    <View style={{ gap: 16 }}>
      {target ? (
        <CalorieCard eaten={day.eaten} target={target} />
      ) : (
        <Card>
          <Text color={c.ink2}>No targets yet. Finish your plan in Profile.</Text>
        </Card>
      )}

      {target && over > 0 && <InsightCard headline="A little over. No stress." reason={positiveNote} />}

      {pastDay ? (
        <PastDayMeals day={day} date={pastDay} />
      ) : (
        <>
          <HydrationAndHealth current={current} />
          <TodayWeight />
          {/* Design 16: workouts for free users. */}
          <WorkoutUnlockBanner />
        </>
      )}
    </View>
  );
}

/**
 * Recovery (left) and Hydration (right, swapped 2026-11-30) side by side, same height, with Steps today | this week's daily average as one block under them
 * (user request 2026-11-30). Without health numbers Hydration takes the full width, with the
 * "Connect …" prompt above it when that applies.
 */
function HydrationAndHealth({ current }: { current: boolean }) {
  const health = useHealthToday();
  if (health.kind === "ready" || health.kind === "loading") {
    return (
      <>
        <View style={{ flexDirection: "row", gap: 12 }}>
          <View style={{ flex: 1 }}>
            {health.kind === "ready" ? (
              <RecoveryCard s={health.s} source={health.source} sample={health.sample} />
            ) : (
              <Skeleton height={PAIR_MIN_HEIGHT} radius={radius.card} />
            )}
          </View>
          <HydrationCard compact active={current} />
        </View>
        {health.kind === "ready" ? (
          <StepsCard s={health.s} source={health.source} sample={health.sample} />
        ) : (
          <Skeleton height={112} radius={radius.card} />
        )}
      </>
    );
  }
  return (
    <>
      {health.kind === "prompt" && <HealthConnectPrompt label={health.label} onHide={health.hide} />}
      <HydrationCard active={current} />
    </>
  );
}

function TodayWeight() {
  const progress = useQuery(progressQuery);
  if (progress.isPending) return <Skeleton height={150} radius={radius.card} />;
  if (progress.isError) return <QueryError error={progress.error} onRetry={() => progress.refetch()} />;
  return (
    <FadeIn>
      <WeightCard p={progress.data} />
    </FadeIn>
  );
}

/** A past day on Home: its meals are on the Meals tab (same day). */
function PastDayMeals({ day, date }: { day: Day; date: string }) {
  const c = useColors();
  const styles = useStyles();
  const count = day.meals.length;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.navigate("/meals")}
      style={({ pressed }) => [styles.pastMeals, pressed && { backgroundColor: c.sunken }]}
    >
      <UtensilsCrossed size={20} color={c.ink2} />
      <View style={{ flex: 1 }}>
        <Text weight={600}>{count ? `${count} meal${count === 1 ? "" : "s"} logged` : "Nothing logged"}</Text>
        <Text size={13} color={c.ink3}>
          {canLogOn(date) ? "See or add meals for " : "View meals for "}
          {date === recentDays()[1] ? "yesterday" : dayLabel(date)}
        </Text>
      </View>
      <ChevronRight size={20} color={c.ink3} />
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  pastMeals: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 16,
    borderRadius: radius.card,
    backgroundColor: c.surface,
  },
}));
