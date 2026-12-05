import { useQuery } from "@tanstack/react-query";
import { Trash2 } from "lucide-react-native";
import { useState } from "react";
import { Linking, View } from "react-native";
import { Sheet } from "@/components/sheet";
import { Button, Chip, FieldError, MenuGroup, MenuRow, Text, TextField } from "@/components/ui";
import { api } from "@/lib/api";
import { billingQuery } from "@/lib/queries";
import { queryClient } from "@/lib/query";
import { fonts, makeStyles, radius, useColors } from "@/lib/theme";
import { ACCOUNT_DELETE_GRACE_DAYS, type DeleteReason } from "@fitr8/contracts";
import { SUPPORT_EMAIL } from "@/lib/support";

const LEAVE_REASONS: { value: DeleteReason; label: string }[] = [
  { value: "logging_effort", label: "Logging takes too long" },
  { value: "inaccurate", label: "Numbers felt wrong" },
  { value: "price", label: "Too expensive" },
  { value: "goal_reached", label: "I reached my goal" },
  { value: "privacy", label: "Privacy worries" },
  { value: "other_app", label: "Using another app" },
  { value: "other", label: "Something else" },
];

/** A store's own subscriptions page (the one that billed it, whatever phone this is). */
const storeManageUrl = (store: string) =>
  store === "APP_STORE"
    ? "https://apps.apple.com/account/subscriptions"
    : "https://play.google.com/store/account/subscriptions";

/** The day the account is erased if deleted now ("1 Jan 2027"). */
const eraseDate = () =>
  new Date(Date.now() + ACCOUNT_DELETE_GRACE_DAYS * 86_400_000).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/**
 * Delete account, deliberately slow: 1) what goes (Premium ends with the account), an optional "why" (reasons and a
 * note, stored without the user) and "Sign out instead"; 2) type DELETE, then the red button deletes.
 * No extra confirm dialog: it is a second Modal over this sheet's Modal, which iOS refuses to present
 * (the button then did nothing). Typing DELETE is the deliberate step.
 * 30-day deletion (2026-12-01, user): the confirm step says what happens next in a highlighted box
 * (signed out now, erased for good after 30 days, email us to recover before then); the API
 * closes the account and erases it after ACCOUNT_DELETE_GRACE_DAYS.
 */
export function DangerZone({ onDeleted, onSignOut }: { onDeleted: () => void; onSignOut: () => void }) {
  const c = useColors();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const billing = useQuery(billingQuery).data;
  // Premium bought in the App Store / Google Play that will renew: the store must cancel it.
  const storeRenews =
    billing?.plan === "PRO" && billing.willRenew && (billing.store === "APP_STORE" || billing.store === "PLAY_STORE")
      ? billing.store
      : null;
  const [step, setStep] = useState<"why" | "confirm">("why");
  const [reasons, setReasons] = useState<DeleteReason[]>([]);
  const [feedback, setFeedback] = useState("");
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setOpen(false);
    setStep("why");
    setTyped("");
    setError(null);
  };
  const toggle = (r: DeleteReason) => setReasons((all) => (all.includes(r) ? all.filter((x) => x !== r) : [...all, r]));

  async function remove() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/account", {
        method: "DELETE",
        json: { reasons, ...(feedback.trim() ? { feedback: feedback.trim() } : {}) },
      });
      setOpen(false);
      queryClient.clear();
      onDeleted();
    } catch {
      setError("Couldn't delete your account. Try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <MenuGroup>
        <MenuRow
          icon={Trash2}
          title="Delete account"
          subtitle={`Closes it now, erased for good after ${ACCOUNT_DELETE_GRACE_DAYS} days`}
          onPress={() => setOpen(true)}
        />
      </MenuGroup>
      <Sheet open={open} onClose={close} title={step === "why" ? "Before you go" : "Delete your account?"}>
        {step === "why" ? (
          <>
            <Text color={c.ink2}>
              Deleting closes your account straight away, and {ACCOUNT_DELETE_GRACE_DAYS} days later erases, for good:
              your profile and goal, meals and food photos, water, weigh-ins and measurements, workouts and plan, coach
              chats and memory, health app data, reminders and Premium status. Premium members can download meals,
              weigh-ins and measurements first from Settings → Privacy &amp; data.
            </Text>
            <Text size={13} color={c.ink3}>
              When the {ACCOUNT_DELETE_GRACE_DAYS} days are up, photos leave our storage (within hours if storage is
              briefly unavailable). Copies in encrypted backups expire on their own. Food data you added from nutrition
              labels stays, with nothing linking it to you.
            </Text>
            {storeRenews ? (
              // Apple / Google bill this subscription: deleting the account can't stop it.
              <View style={{ gap: 8 }}>
                <Text size={13} color={c.ink2}>
                  Your Premium subscription is billed by {storeRenews === "APP_STORE" ? "Apple" : "Google Play"}.
                  Deleting your account doesn&apos;t cancel it: cancel it there first so you aren&apos;t charged again.
                </Text>
                <Button
                  variant="secondary"
                  onPress={() => void Linking.openURL(storeManageUrl(storeRenews)).catch(() => undefined)}
                >
                  Manage subscription
                </Button>
              </View>
            ) : (
              <Text size={13} color={c.ink3}>
                Deleting your account also ends Premium on it, so nothing more is charged.
              </Text>
            )}
            <View style={{ gap: 8 }}>
              <Text weight={600}>Why are you leaving? (optional)</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {LEAVE_REASONS.map((r) => (
                  <Chip key={r.value} selected={reasons.includes(r.value)} onPress={() => toggle(r.value)}>
                    {r.label}
                  </Chip>
                ))}
              </View>
              <TextField
                accessibilityLabel="What could we do better? (optional)"
                value={feedback}
                onChangeText={setFeedback}
                placeholder="What could we do better? (optional)"
                multiline
                maxLength={1000}
                style={[styles.confirm, { height: 96, paddingTop: 12, textAlignVertical: "top" }]}
              />
              <Text size={12} color={c.ink3}>
                Your answer is kept without your name or email, only to make FITR8 better.
              </Text>
            </View>
            <Button variant="secondary" onPress={() => setStep("confirm")}>
              Continue to delete
            </Button>
            <Button
              onPress={() => {
                close();
                onSignOut();
              }}
            >
              Just sign out instead
            </Button>
            <Button variant="secondary" onPress={close}>
              Keep my account
            </Button>
          </>
        ) : (
          <>
            <View style={styles.notice} accessibilityRole="summary">
              <Text weight={600} color={c.ink}>
                What happens next
              </Text>
              <Text size={14} color={c.ink2}>
                • You&apos;re signed out on every device now, and you can&apos;t sign in to this account.
              </Text>
              <Text size={14} color={c.ink2}>
                • On {eraseDate()}, {ACCOUNT_DELETE_GRACE_DAYS} days from now, your account and all its data are
                completely removed from our servers. This can&apos;t be undone.
              </Text>
              <Text size={14} color={c.ink2}>
                • Changed your mind? Email <Text weight={600}>{SUPPORT_EMAIL}</Text> from your account&apos;s email
                before then and we&apos;ll restore it.
              </Text>
            </View>
            <Text color={c.ink2}>Type DELETE to confirm.</Text>
            <TextField
              accessibilityLabel="Type DELETE to confirm"
              value={typed}
              onChangeText={setTyped}
              autoCapitalize="characters"
              autoCorrect={false}
              placeholder="DELETE"
              style={styles.confirm}
            />
            {error && <FieldError>{error}</FieldError>}
            <Button
              variant="danger"
              onPress={() => void remove()}
              loading={busy}
              disabled={typed.trim().toUpperCase() !== "DELETE"}
            >
              Delete my account
            </Button>
            <Button variant="secondary" onPress={close} disabled={busy}>
              Keep my account
            </Button>
          </>
        )}
      </Sheet>
    </>
  );
}

// The bold, spaced-out text of the delete sheet's inputs (on top of TextField's box).
const useStyles = makeStyles((c) => ({
  confirm: { fontFamily: fonts.sans600, fontSize: 18, letterSpacing: 2 },
  // The "what happens next" box on the confirm step (30-day deletion).
  notice: { gap: 6, padding: 14, borderRadius: radius.box, backgroundColor: c.cautionSoft },
}));
