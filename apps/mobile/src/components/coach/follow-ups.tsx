import { CornerDownRight } from "lucide-react-native";
import { View } from "react-native";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { PressableScale, Text } from "@/components/ui";
import { haptic } from "@/lib/haptics";
import { makeStyles, useColors } from "@/lib/theme";

/**
 * The coach's follow-up questions under its latest reply: tap one to ask it. They slide in one after
 * another once the reply has finished, and go away when anything new is asked.
 */
export function FollowUps({
  items,
  disabled,
  onPick,
}: {
  items: string[];
  disabled: boolean;
  onPick: (text: string) => void;
}) {
  const c = useColors();
  const styles = useStyles();
  const reduce = useReducedMotion();
  if (!items.length) return null;
  return (
    <View style={styles.wrap} accessibilityRole="list" accessibilityLabel="Suggested questions">
      {items.map((q, i) => (
        <Animated.View key={q} entering={reduce ? undefined : FadeInDown.delay(120 + i * 90).duration(300)}>
          <PressableScale
            accessibilityRole="button"
            accessibilityHint="Asks your coach this"
            disabled={disabled}
            onPress={() => {
              haptic.select();
              onPick(q);
            }}
            style={[styles.chip, disabled && { opacity: 0.5 }]}
          >
            <CornerDownRight size={14} color={c.brandText} strokeWidth={2.2} />
            <Text variant="labelMedium" style={{ flexShrink: 1 }}>
              {q}
            </Text>
          </PressableScale>
        </Animated.View>
      ))}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  // Lined up under the reply text (avatar 28 + gap 8).
  wrap: { gap: 8, paddingLeft: 36, alignItems: "flex-start" },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 12,
    paddingRight: 14,
    paddingVertical: 10,
    borderRadius: 100,
    borderWidth: 1,
    borderColor: c.line,
    backgroundColor: c.surface,
  },
}));
