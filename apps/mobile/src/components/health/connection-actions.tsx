import { RefreshCw } from "lucide-react-native";
import { MenuGroup, MenuRow } from "@/components/ui";
import { threeLetterMonths } from "@/lib/profile-summary";

/** "25 Nov, 9:41 am" */
const syncedAt = (iso: string) =>
  threeLetterMonths(
    new Date(iso).toLocaleString("en-IN", { hour: "numeric", minute: "2-digit", day: "numeric", month: "short" }),
  );

/**
 * The connected health app's one action: sync now, with the last sync time. Disconnect, "disconnect
 * and delete" and "choose what it shares" were removed on both platforms (user decision 2026-11-30);
 * access stays in the health app's own settings and synced data goes with account deletion.
 */
export function ConnectionActions({
  lastSyncAt,
  syncing,
  onSync,
}: {
  lastSyncAt: string | null;
  syncing: boolean;
  onSync: () => void;
}) {
  return (
    <MenuGroup>
      <MenuRow
        icon={RefreshCw}
        accent
        title={syncing ? "Syncing…" : "Sync now"}
        subtitle={lastSyncAt ? `Last synced ${syncedAt(lastSyncAt)}` : "First sync in progress"}
        disabled={syncing}
        onPress={onSync}
      />
    </MenuGroup>
  );
}
