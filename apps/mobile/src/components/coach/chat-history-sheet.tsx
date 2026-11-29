import type { CoachConversationSummary } from "@fitr8/contracts";
import { useQuery } from "@tanstack/react-query";
import { MessageSquareText, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import { Line } from "@/components/skeletons";
import { Sheet } from "@/components/sheet";
import { AnimatedRow, FieldError, PressableScale, Text } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { haptic } from "@/lib/haptics";
import { COACH_CHATS_KEY } from "@/lib/use-coach-chat";
import { makeStyles, radius, useColors } from "@/lib/theme";

/**
 * Past coach chats, newest first (the last 30): tap one to reopen it, the bin deletes it after a
 * confirm. The open chat is marked. What the coach remembers is kept either way.
 */
export function ChatHistorySheet({
  open,
  onClose,
  currentId,
  onOpen,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  currentId: string | null;
  onOpen: (id: string) => void;
  onDelete: (id: string) => Promise<void>;
}) {
  const c = useColors();
  const styles = useStyles();
  const chats = useQuery({
    queryKey: COACH_CHATS_KEY,
    queryFn: ({ signal }) => api<CoachConversationSummary[]>("/api/coach/conversations", { signal }),
    enabled: open,
  });
  const [error, setError] = useState<string | null>(null);

  async function remove(chat: CoachConversationSummary) {
    const ok = await confirmAction("Delete this chat?", chat.title, "Delete");
    if (!ok) return;
    setError(null);
    try {
      await onDelete(chat.id);
      haptic.soft();
    } catch (e) {
      setError(errorMessage(e, "Couldn't delete that chat. Try again."));
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Past chats" subtitle="Your coach still remembers what you told it.">
      <View style={{ gap: 8, paddingBottom: 8 }}>
        {error && <FieldError>{error}</FieldError>}
        {chats.isPending ? (
          [0, 1, 2].map((i) => (
            <View key={i} style={[styles.row, { gap: 8 }]}>
              <View style={{ flex: 1, gap: 6 }}>
                <Line tone="card" width="70%" />
                <Line tone="card" width="30%" height={10} />
              </View>
            </View>
          ))
        ) : chats.isError ? (
          <FieldError>{errorMessage(chats.error, "Couldn't load your chats.")}</FieldError>
        ) : chats.data.length === 0 ? (
          <View style={styles.empty}>
            <MessageSquareText size={22} color={c.ink3} strokeWidth={2} />
            <Text variant="bodySm" color={c.ink2} center>
              No past chats yet. Ask your coach anything to start one.
            </Text>
          </View>
        ) : (
          chats.data.map((chat) => {
            const current = chat.id === currentId;
            return (
              <AnimatedRow key={chat.id}>
                <View style={[styles.row, current && { backgroundColor: c.brandSoft }]}>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`${chat.title}, ${when(chat.updatedAt)}${current ? ", open now" : ""}`}
                    onPress={() => {
                      onClose();
                      onOpen(chat.id);
                    }}
                    style={{ flex: 1, gap: 2 }}
                  >
                    <Text variant="labelStrong" numberOfLines={1}>
                      {chat.title}
                    </Text>
                    <Text variant="caption" color={current ? c.brandText : c.ink3}>
                      {current ? "Open now" : when(chat.updatedAt)}
                    </Text>
                  </PressableScale>
                  <PressableScale
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${chat.title}`}
                    hitSlop={8}
                    onPress={() => void remove(chat)}
                    style={styles.bin}
                  >
                    <Trash2 size={17} color={c.ink3} strokeWidth={2} />
                  </PressableScale>
                </View>
              </AnimatedRow>
            );
          })
        )}
      </View>
    </Sheet>
  );
}

/** "Today, 4:30 pm", "Yesterday", "Monday", "12 Nov" — in the phone's own time zone. */
function when(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days <= 0) return `Today, ${d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }).toLowerCase()}`;
  if (days === 1) return "Yesterday";
  if (days < 7) return d.toLocaleDateString("en-IN", { weekday: "long" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

const useStyles = makeStyles((c) => ({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    paddingLeft: 14,
    paddingRight: 8,
    borderRadius: radius.input,
    backgroundColor: c.ground,
  },
  bin: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", gap: 8, paddingVertical: 20 },
}));
