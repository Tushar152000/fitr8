import { router } from "expo-router";
import { CircleHelp, Mail, MessageCircle, MessageSquare } from "lucide-react-native";
import { ProfilePage } from "@/components/profile/profile-page";
import { MenuGroup, MenuRow } from "@/components/ui";
import { chatOnWhatsApp, emailSupport } from "@/lib/support";

/**
 * Figma frame 14 "Profile / Help & support": FAQs, chat with support (WhatsApp since 2026-12-01),
 * email support, send feedback.
 */
export default function SupportScreen() {
  return (
    <ProfilePage title="Help & support" intro="We usually reply within a few hours.">
      <MenuGroup>
        <MenuRow icon={CircleHelp} title="FAQs" onPress={() => router.push("/support/faq")} />
        <MenuRow
          icon={MessageSquare}
          title="Chat with support"
          subtitle="On WhatsApp · usually replies in a few hours"
          accessibilityLabel="Chat with support on WhatsApp, usually replies in a few hours"
          onPress={() => void chatOnWhatsApp()}
        />
        <MenuRow icon={Mail} title="Email support" onPress={() => void emailSupport()} />
        <MenuRow icon={MessageCircle} title="Send feedback" onPress={() => router.push("/support/feedback")} />
      </MenuGroup>
    </ProfilePage>
  );
}
