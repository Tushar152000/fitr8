import { Platform, Share } from "react-native";

/**
 * Where the invite sends a friend: the store listing, never the website (2026-12-04, store review:
 * the website sells Premium, and the app must not point to where Premium is sold). Play's link is
 * fixed by the package name; the App Store's needs the app id, set as EXPO_PUBLIC_APP_STORE_URL
 * once the listing exists (until then the note says to search the App Store).
 */
const PLAY_URL = "https://play.google.com/store/apps/details?id=com.fitr8.app";
const APP_STORE_URL = process.env.EXPO_PUBLIC_APP_STORE_URL || null;

function inviteLine(): string {
  if (Platform.OS === "ios")
    return APP_STORE_URL ? `Try it 👉 ${APP_STORE_URL}` : "Get it: search FITR8 on the App Store";
  return `Try it 👉 ${PLAY_URL}`;
}

/**
 * The invite note (2026-12-01, user: sell all of FITR8, not just meal tracking; written for
 * WhatsApp, where most invites go). The link sits in the text once.
 */
export const INVITE_MESSAGE = [
  "I've been using FITR8 to get fit 💪 and it's so much more than a calorie counter:",
  "",
  "📸 Snap your meal, get calories and macros (works on Indian food too)",
  "🤖 An AI coach that knows your day and your goal",
  "🏋️ A weekly workout plan built for you: gym, running or yoga",
  "💧 Water tracking and custom reminders, so you never miss a habit",
  "❤️ Connects with Apple Health and Health Connect for steps and sleep",
  "",
  inviteLine(),
].join("\n");

/**
 * Profile "Invite a friend": the system share sheet with the note above. Only `message` is passed:
 * on iOS a separate `url` is appended by apps like WhatsApp, which showed the link twice. A
 * dismissed sheet or a browser without Web Share is not an error.
 */
export async function inviteFriend(): Promise<void> {
  try {
    await Share.share({ message: INVITE_MESSAGE, title: "Try FITR8" });
  } catch {
    // Nothing to do: the user closed the sheet, or sharing isn't available here.
  }
}
