import { FileText, Shield, Users } from "lucide-react-native";
import { ExportRow } from "@/components/profile/export-row";
import { ProfilePage } from "@/components/profile/profile-page";
import { MenuGroup, MenuRow } from "@/components/ui";
import { showLegal } from "@/lib/legal";

/**
 * Settings → Privacy & data: export everything as CSV, and the legal pages (native screens with
 * Share: privacy policy, terms & conditions, community guidelines). Deleting the account is under
 * Account.
 */
export default function PrivacyScreen() {
  return (
    <ProfilePage
      title="Privacy & data"
      eyebrow="Settings"
      intro="Download a copy of your data, or read how FITR8 looks after it."
    >
      <MenuGroup>
        <ExportRow />
      </MenuGroup>
      <MenuGroup label="Legal">
        <MenuRow icon={Shield} title="Privacy policy" onPress={() => showLegal("privacy")} />
        <MenuRow icon={FileText} title="Terms & conditions" onPress={() => showLegal("terms")} />
        <MenuRow icon={Users} title="Community guidelines" onPress={() => showLegal("community-guidelines")} />
      </MenuGroup>
    </ProfilePage>
  );
}
