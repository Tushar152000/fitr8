import type { BillingDto } from "@fitr8/contracts";
import { useQuery } from "@tanstack/react-query";
import { Crown } from "lucide-react-native";
import { View } from "react-native";
import { MovingGradient, PillButton, ProgressFill, StatusPill, Text } from "@/components/ui";
import { openPremiumScreen } from "@/lib/premium";
import { manageSubscription, purchasesAvailable, thisStore } from "@/lib/purchases";
import { threeLetterMonths } from "@/lib/profile-summary";
import { billingQuery, usageQuery } from "@/lib/queries";
import { makeStyles, radius, useColors } from "@/lib/theme";

/**
 * Frame 8's plan card under the header (white card, Elevation/Card). Free: crown tile, "Free plan",
 * which features are Premium and "Get Premium" (the Premium screen; "About Premium" in a build that
 * doesn't sell). Premium: crown tile + "Fitr8 Premium" + an "Active" tag, the status line, the plan,
 * today's photo scans and, for Premium bought in this phone's store, "Manage subscription" (the
 * store's own page; the stores require it to be easy to find). Nothing points to the website.
 * `pro` (from /api/me) is only the fallback until GET /api/billing has loaded.
 */
export function PlanCard({ pro }: { pro: boolean }) {
  const billing = useQuery(billingQuery);
  const isPro = billing.data ? billing.data.plan === "PRO" : pro;
  return isPro ? <PremiumCard billing={billing.data} /> : <FreeCard billing={billing.data} />;
}

/** Lime crown on the always-dark tile, in both themes. */
const LIME = "#C2E04A";

/** 44 px rounded tile with the moving gradient and a lime crown. */
function CrownTile() {
  const styles = useStyles();
  return (
    <View style={styles.tile}>
      <MovingGradient width={44} height={44} />
      <View>
        <Crown size={20} color={LIME} strokeWidth={2} />
      </View>
    </View>
  );
}

/** "the App Store" / "Google Play" for the store that bills this account's store subscription. */
const storeName = (store: string | null | undefined) => (store === "APP_STORE" ? "the App Store" : "Google Play");

/**
 * A store subscription that gives no Premium right now but isn't over: what to tell the user, and
 * whether the fix is in the store (not a new purchase, which the store would refuse anyway).
 */
function storeIssue(b: BillingDto | undefined): string | null {
  if (!b || (b.store !== "APP_STORE" && b.store !== "PLAY_STORE")) return null;
  switch (b.storeStatus) {
    case "BILLING_RETRY":
    case "ON_HOLD":
      return `Premium is paused: the payment didn't go through. Update your payment method in ${storeName(b.store)}.`;
    case "PAUSED":
      return "Premium is paused until your subscription resumes in Google Play.";
    case "PENDING":
      return `Your payment is still processing in ${storeName(b.store)}. Premium turns on when it goes through.`;
    default:
      return null;
  }
}

function FreeCard({ billing }: { billing: BillingDto | undefined }) {
  const c = useColors();
  const styles = useStyles();
  const issue = storeIssue(billing);
  if (issue) {
    return (
      <View style={styles.card}>
        <View style={styles.head}>
          <CrownTile />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="heading3" color={c.ink} accessibilityRole="header">
              Fitr8 Premium
            </Text>
            <Text variant="labelRegular" color={c.ink2} style={{ lineHeight: 18 }}>
              {issue}
            </Text>
          </View>
        </View>
        {billing?.store === thisStore && (
          <PillButton
            variant="primary"
            label="Manage subscription"
            onPress={() => void manageSubscription()}
            style={styles.action}
          />
        )}
      </View>
    );
  }
  const due = billing?.webStatus === "due";
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <CrownTile />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading3" color={c.ink} accessibilityRole="header">
            {due ? "Fitr8 Premium" : "Free plan"}
          </Text>
          {due && (
            <Text variant="labelRegular" color={c.ink2}>
              Premium is paused: a payment is due
            </Text>
          )}
        </View>
      </View>
      {!due && (
        <Text variant="labelRegular" color={c.ink2} style={{ lineHeight: 18 }}>
          The AI coach, photo and barcode scanning, the weekly workout plan and data export are part of Premium.
        </Text>
      )}
      <PillButton
        variant={purchasesAvailable ? "primary" : "soft"}
        label={purchasesAvailable ? "Get Premium" : "About Premium"}
        onPress={() => openPremiumScreen("profile")}
        style={styles.action}
      />
    </View>
  );
}

const DAY = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** The neutral one-line status of a Premium account (no instructions about paying). */
function premiumStatus(b: BillingDto | undefined, formatDate: (iso: string) => string): string {
  if (!b || b.lifetime || !b.proUntil) return "Premium";
  const until = formatDate(b.proUntil);
  if (b.storeStatus === "GRACE") {
    return `Payment problem: update it in ${storeName(b.store)} by ${until} to keep Premium`;
  }
  switch (b.webStatus) {
    case "trial":
      return `Free trial until ${until}`;
    case "active":
      return `Renews on ${until}`;
    case "cancelling":
      return `Premium until ${until}`;
    case "due":
      return "Premium is paused: a payment is due";
    default:
      return b.willRenew ? `Renews on ${until}` : `Premium until ${until}`;
  }
}

function PremiumCard({ billing: b }: { billing: BillingDto | undefined }) {
  const c = useColors();
  const styles = useStyles();
  const usage = useQuery(usageQuery);
  const u = usage.data;
  const status = premiumStatus(b, (iso) => threeLetterMonths(DAY.format(new Date(iso))));
  const plan = b?.lifetime ? "Lifetime" : b?.period === "year" ? "Yearly" : b?.period === "month" ? "Monthly" : null;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <CrownTile />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="heading3" color={c.ink} accessibilityRole="header">
            Fitr8 Premium
          </Text>
          <Text variant="labelRegular" color={c.ink2}>
            {status}
          </Text>
        </View>
        <StatusPill label="Active" />
      </View>

      {(plan || u) && (
        <View style={styles.rows}>
          {plan && <Row label="Plan" value={plan} />}
          {u && (
            <View style={{ gap: 8 }}>
              <Row label="Photo scans today" value={`${u.left} of ${u.limit} left`} />
              <ProgressFill
                fraction={u.limit ? u.left / u.limit : 0}
                color={c.brand}
                trackStyle={styles.track}
                fillStyle={styles.fill}
              />
            </View>
          )}
        </View>
      )}
      {b?.store === thisStore && (
        <PillButton
          variant="soft"
          label="Manage subscription"
          onPress={() => void manageSubscription()}
          style={styles.action}
        />
      )}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
      <Text variant="labelRegular" color={c.ink2}>
        {label}
      </Text>
      <Text variant="labelStrong" color={c.ink} tabular numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((c, shadows) => ({
  card: { gap: 14, padding: 20, borderRadius: radius.card, backgroundColor: c.surface, ...shadows.card },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  tile: {
    width: 44,
    height: 44,
    borderRadius: radius.tile,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
  },
  rows: { gap: 12, padding: 14, borderRadius: radius.box, backgroundColor: c.ground },
  track: { height: 6, borderRadius: 3, backgroundColor: c.sunken, overflow: "hidden" },
  fill: { borderRadius: 3 },
  action: { alignSelf: "stretch" },
}));
