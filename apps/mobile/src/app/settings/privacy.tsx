import { router } from "expo-router";
import { FileText, Heart, Mail, Shield, Users } from "lucide-react-native";
import { Platform } from "react-native";
import { healthAppLabel } from "@/components/health/status";
import { ExportRow } from "@/components/profile/export-row";
import { ProfilePage } from "@/components/profile/profile-page";
import { MenuGroup, MenuRow } from "@/components/ui";
import { showLegal } from "@/lib/legal";
import { emailSupport } from "@/lib/support";

/** Where the person turns FITR8's health access off (Privacy §5): the platform's own settings. */
const HEALTH_ACCESS_HINT =
  Platform.OS === "ios"
    ? "Stop sharing: Settings → Health → Data Access & Devices → FITR8"
    : "Stop sharing: Health Connect → App permissions → FITR8";

/**
 * Settings → Privacy & data: export (CSV of meals, weigh-ins and measurements), how to stop health
 * sharing, the email route for privacy requests (access, correction, deletion, complaints: Privacy
 * §8), and the legal pages (native screens with Share). Deleting the account is under Account.
 */
export default function PrivacyScreen() {
  return (
    <ProfilePage
      title="Privacy & data"
      eyebrow="Settings"
      intro="Download a copy of your data, ask us about it, or read how FITR8 looks after it."
    >
      <MenuGroup>
        <ExportRow />
        {Platform.OS === "web" ? null : (
          <MenuRow
            icon={Heart}
            title={`${healthAppLabel()} access`}
            subtitle={HEALTH_ACCESS_HINT}
            onPress={() => router.push("/health")}
          />
        )}
        <MenuRow
          icon={Mail}
          title="Privacy request"
          subtitle="Ask for a copy, a correction or deletion of your data, or raise a concern"
          onPress={() => void emailSupport("Privacy request")}
        />
      </MenuGroup>
      <MenuGroup label="Legal">
        <MenuRow icon={Shield} title="Privacy policy" onPress={() => showLegal("privacy")} />
        <MenuRow icon={FileText} title="Terms & conditions" onPress={() => showLegal("terms")} />
        <MenuRow icon={Users} title="Community guidelines" onPress={() => showLegal("community-guidelines")} />
      </MenuGroup>
    </ProfilePage>
  );
}
