import type { CoachFeedbackRating } from "@fitr8/contracts";
import { Share2, ThumbsDown, ThumbsUp, type LucideIcon } from "lucide-react-native";
import { Share, View } from "react-native";
import { PressableScale, Text } from "@/components/ui";
import { makeStyles, useColors } from "@/lib/theme";

/**
 * Under a finished reply: helpful / not helpful (tap again to clear) and share. The rating goes to
 * FITR8 to improve the coach; "Thanks" confirms it quietly.
 */
export function ReplyActions({
  text,
  feedback,
  onRate,
}: {
  text: string;
  feedback: CoachFeedbackRating | null;
  onRate: (rating: CoachFeedbackRating) => void;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View style={styles.row}>
      <Action icon={ThumbsUp} label="Helpful" active={feedback === "up"} onPress={() => onRate("up")} />
      <Action icon={ThumbsDown} label="Not helpful" active={feedback === "down"} onPress={() => onRate("down")} />
      {text.length > 0 && (
        <Action
          icon={Share2}
          label="Share"
          active={false}
          onPress={() => void Share.share({ message: text }).catch(() => {})}
        />
      )}
      {feedback && (
        <Text variant="caption" color={c.ink3}>
          {feedback === "up" ? "Thanks!" : "Thanks, we'll use this to improve"}
        </Text>
      )}
    </View>
  );
}

function Action({
  icon: Icon,
  label,
  active,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const c = useColors();
  const styles = useStyles();
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      hitSlop={6}
      onPress={onPress}
      style={[styles.action, active && { backgroundColor: c.brandSoft }]}
    >
      <Icon
        size={15}
        color={active ? c.brandText : c.ink3}
        fill={active && Icon !== Share2 ? c.brandText : "transparent"}
        strokeWidth={2}
        absoluteStrokeWidth
      />
    </PressableScale>
  );
}

const useStyles = makeStyles(() => ({
  row: { flexDirection: "row", alignItems: "center", gap: 2 },
  action: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
}));
