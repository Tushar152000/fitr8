import { View } from "react-native";
import { Button, FieldError, Text } from "@/components/ui";
import { showLegal } from "@/lib/legal";
import { makeStyles, useColors } from "@/lib/theme";
import type { PremiumScreen } from "@/lib/use-premium-screen";

/**
 * The Premium screen's sticky footer when the app sells Premium (store billing on). One button, the
 * terms the stores require right under it (price, period, trial, auto-renewal, where to cancel:
 * App Store 3.1.2, Google Play subscriptions policy), then Restore · Terms · Privacy and a plain
 * "Not now" that always closes. A purchase the server is still confirming swaps the button for
 * "Check again", so nobody is ever asked to pay twice.
 */
export function PurchaseFooter({ screen }: { screen: PremiumScreen }) {
  const c = useColors();
  const styles = useStyles();
  const { busy, pending, loadingPrices, trialDays, chosenPrice, picked, perMonth, storeName, note, error } = screen;
  const cancelWhere =
    storeName === "the App Store" ? "Settings › Apple ID › Subscriptions" : "Google Play › Subscriptions";

  const label = loadingPrices
    ? "Loading plans…"
    : trialDays
      ? `Start your ${trialDays}-day free trial`
      : `Get Premium · ${chosenPrice}`;

  const terms = trialDays
    ? `${trialDays} days free, then ${chosenPrice}. Renews automatically until you cancel in ${cancelWhere}, at least 24 hours before the trial ends.`
    : picked === "year" && perMonth
      ? `${chosenPrice} (${perMonth}/month). Renews automatically until you cancel in ${cancelWhere}.`
      : `${chosenPrice}. Renews automatically until you cancel in ${cancelWhere}.`;

  const link = (text: string, onPress: () => void, disabled = false) => (
    <Text
      variant="captionStrong"
      color={disabled ? c.ink3 : c.ink2}
      onPress={disabled ? undefined : onPress}
      accessibilityRole="link"
      accessibilityState={{ disabled }}
      suppressHighlighting
      style={styles.link}
    >
      {text}
    </Text>
  );

  return (
    <View style={{ gap: 8 }}>
      {pending ? (
        <Button height={50} onPress={screen.check} loading={busy === "check"} disabled={busy !== null}>
          Check again
        </Button>
      ) : (
        <Button
          height={50}
          onPress={screen.buy}
          loading={busy === "buy"}
          disabled={busy !== null || loadingPrices || !chosenPrice}
        >
          {label}
        </Button>
      )}
      {error && <FieldError>{error}</FieldError>}
      {note && (
        <Text variant="labelMedium" color={c.ink2} center accessibilityLiveRegion="polite">
          {note}
        </Text>
      )}
      {!pending && chosenPrice && (
        <Text variant="caption" color={c.ink2} center tabular>
          {terms}
        </Text>
      )}
      <View style={styles.links}>
        {link(busy === "restore" ? "Restoring…" : "Restore", screen.restore, busy !== null)}
        {link("Terms", () => showLegal("terms"))}
        {link("Privacy", () => showLegal("privacy"))}
        {link("Not now", screen.close, busy === "buy")}
      </View>
    </View>
  );
}

/** The footer without store billing (Expo Go, web preview): what the account has and "Check again". */
export function CheckFooter({ screen }: { screen: PremiumScreen }) {
  const c = useColors();
  const status =
    screen.billing?.webStatus === "due" ? "Premium is paused: a payment is due." : "Your account is on the free plan.";
  return (
    <View style={{ gap: 8 }}>
      <Text variant="labelMedium" color={c.ink2} center accessibilityLiveRegion="polite">
        {screen.error ?? screen.note ?? status}
      </Text>
      <Button height={50} variant="secondary" onPress={screen.check} loading={screen.busy === "check"}>
        Check again
      </Button>
      <Text
        variant="captionStrong"
        color={c.ink2}
        center
        onPress={screen.close}
        accessibilityRole="button"
        suppressHighlighting
        style={{ paddingVertical: 6 }}
      >
        Close
      </Text>
    </View>
  );
}

const useStyles = makeStyles(() => ({
  links: { flexDirection: "row", justifyContent: "center", gap: 18 },
  // Small text, but a comfortable tap area.
  link: { paddingVertical: 6, paddingHorizontal: 2 },
}));
