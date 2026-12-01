import { router, type ErrorBoundaryProps } from "expo-router";
import { CircleHelp, Mail, MessageCircle } from "lucide-react-native";
import { ProfilePage } from "@/components/profile/profile-page";
import { Button, MenuGroup, MenuRow, Text, WhatsAppIcon } from "@/components/ui";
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
          icon={WhatsAppIcon}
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

/**
 * If the page ever fails to render (2026-12-02: reported closing the app), it still offers the
 * two ways to reach us, as plain buttons.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <ProfilePage title="Help & support">
      <Text variant="bodySm">This page didn&apos;t load. You can still reach us:</Text>
      <Button onPress={() => void chatOnWhatsApp()}>Chat on WhatsApp</Button>
      <Button variant="secondary" onPress={() => void emailSupport()}>
        Email support
      </Button>
      <Button variant="secondary" onPress={() => void retry()}>
        Try again
      </Button>
    </ProfilePage>
  );
}
