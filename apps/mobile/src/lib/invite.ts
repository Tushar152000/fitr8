import { Share } from "react-native";

/** The public website; it links to both stores. */
export const INVITE_URL = "https://www.fitr8.com";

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
  `Try it free 👉 ${INVITE_URL}`,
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
