import type { CoachWaterCard, CoachWeighInCard } from "@fitr8/contracts";
import { router } from "expo-router";
import { Check, ChevronRight, Droplet, Scale, type LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { PressableScale, ProgressFill, Text } from "@/components/ui";
import { formatInt } from "@/lib/format";
import { makeStyles, radius, useColors } from "@/lib/theme";

/** Water the coach logged: the day's total against the target; tap goes back to Home. */
export function WaterLoggedCard({ card }: { card: CoachWaterCard }) {
  const c = useColors();
  const pct = card.targetMl > 0 ? Math.min(1, card.consumedMl / card.targetMl) : 0;
  const litres = (ml: number) => (ml / 1000).toFixed(ml % 1000 === 0 ? 0 : 1);
  return (
    <LoggedCard
      icon={Droplet}
      tint={c.water}
      tintSoft={c.waterSoft}
      title={`${formatInt(card.ml)} ml water logged`}
      meta={
        card.targetMl > 0
          ? `${litres(card.consumedMl)} of ${litres(card.targetMl)} L today`
          : `${litres(card.consumedMl)} L today`
      }
      onPress={() => router.dismissTo("/today")}
    >
      {card.targetMl > 0 && (
        <ProgressFill
          fraction={pct}
          color={c.water}
          trackStyle={{ height: 6, borderRadius: 3, backgroundColor: c.waterSoft }}
        />
      )}
    </LoggedCard>
  );
}

/** A weigh-in the coach saved, with the change since the one before. Opens Progress. */
export function WeighInCard({ card }: { card: CoachWeighInCard }) {
  const c = useColors();
  const change =
    card.changeKg == null
      ? "Your first weigh-in"
      : card.changeKg === 0
        ? "Same as last time"
        : `${card.changeKg > 0 ? "+" : "−"}${Math.abs(card.changeKg).toFixed(1)} kg since last time`;
  return (
    <LoggedCard
      icon={Scale}
      tint={c.brandText}
      tintSoft={c.brandSoft}
      title={`Weigh-in saved · ${card.weightKg.toFixed(1)} kg`}
      meta={card.waistCm ? `${change} · waist ${formatInt(card.waistCm)} cm` : change}
      onPress={() => router.push("/progress")}
    />
  );
}

function LoggedCard({
  icon: Icon,
  tint,
  tintSoft,
  title,
  meta,
  onPress,
  children,
}: {
  icon: LucideIcon;
  tint: string;
  tintSoft: string;
  title: string;
  meta: string;
  onPress: () => void;
  children?: ReactNode;
}) {
  const c = useColors();
  const styles = useStyles();
  const reduce = useReducedMotion();
  return (
    <Animated.View entering={reduce ? undefined : FadeInDown.duration(280)}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${meta}`}
        onPress={onPress}
        style={styles.card}
      >
        <View style={styles.head}>
          <View style={[styles.icon, { backgroundColor: tintSoft }]}>
            <Icon size={16} color={tint} strokeWidth={2.2} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text variant="labelStrong" style={{ flexShrink: 1 }}>
                {title}
              </Text>
              <Check size={14} color={c.protein} strokeWidth={2.6} />
            </View>
            <Text variant="caption" color={c.ink2}>
              {meta}
            </Text>
          </View>
          <ChevronRight size={18} color={c.ink3} strokeWidth={2} />
        </View>
        {children}
      </PressableScale>
    </Animated.View>
  );
}

const useStyles = makeStyles((c, shadows) => ({
  card: { gap: 12, padding: 14, borderRadius: radius.card, backgroundColor: c.surface, ...shadows.card },
  head: { flexDirection: "row", alignItems: "center", gap: 10 },
  icon: { width: 36, height: 36, borderRadius: radius.tile, alignItems: "center", justifyContent: "center" },
}));
