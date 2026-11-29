import { ArrowDown, RotateCw } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { Bubble, ThreadSkeleton } from "@/components/coach/bubble";
import { ChatHistorySheet } from "@/components/coach/chat-history-sheet";
import { CoachHeader } from "@/components/coach/coach-header";
import { CoachMenu } from "@/components/coach/coach-menu";
import { Composer } from "@/components/coach/composer";
import { FollowUps } from "@/components/coach/follow-ups";
import { Intro } from "@/components/coach/intro";
import { ProblemNotice } from "@/components/coach/problem-notice";
import { Button, Card, FieldError, PressableScale, Text } from "@/components/ui";
import { bubbleIn } from "@/lib/motion";
import { usePremium } from "@/lib/premium";
import { gutter, makeStyles, useColors } from "@/lib/theme";
import { useCoachChat } from "@/lib/use-coach-chat";
import { useKeyboardVisible } from "@/lib/use-keyboard";

/** How close to the end (px) still counts as "reading the latest", so new text keeps it in view. */
const FOLLOW_SLACK = 80;
/** Show "messages left today" from this many down. */
const LOW_LEFT = 5;

/**
 * Chat with the FITR8 coach. Replies stream in; the thread is kept so reopening continues it.
 * Follow-up chips under the latest reply, past chats from the menu, and the thread only follows new
 * text while you're at the end (scrolled up to read, a "latest" button brings you back).
 */
export default function CoachScreen() {
  const c = useColors();
  const styles = useStyles();
  const { locked, isPremium } = usePremium();
  const coachLocked = locked("coach");
  const chat = useCoachChat({ locked: coachLocked });
  const [menu, setMenu] = useState(false);
  const [history, setHistory] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  // Whether the reader is at the end of the thread (a ref for scroll handlers, state for the button).
  const following = useRef(true);
  const [awayFromEnd, setAwayFromEnd] = useState(false);

  const toEnd = useCallback((animated = true) => {
    following.current = true;
    setAwayFromEnd(false);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated }), 50);
  }, []);

  // Opening the keyboard keeps the latest message in view, just above the composer.
  useKeyboardVisible(
    useCallback(() => {
      if (chat.messages.length > 0) toEnd();
    }, [chat.messages.length, toEnd]),
  );

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
    const atEnd = contentOffset.y + layoutMeasurement.height >= contentSize.height - FOLLOW_SLACK;
    following.current = atEnd;
    if (atEnd === awayFromEnd) setAwayFromEnd(!atEnd);
  };

  const send = (text: string) => {
    toEnd();
    void chat.send(text);
  };

  const canSend = chat.draft.trim().length > 0 && !chat.sending && chat.status === "ready";
  const last = chat.messages.at(-1);
  const followUps = last?.role === "assistant" && !last.streaming && !chat.sending ? (last.suggestions ?? []) : [];
  const showLeft = isPremium && chat.left !== null && chat.left <= LOW_LEFT;

  return (
    // The whole screen rides up with the keyboard, the composer on top of it (as in WhatsApp).
    // Padding on Android too: the app is edge-to-edge, so the window no longer resizes for it.
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.ground }} behavior="padding">
      <CoachHeader isPremium={isPremium} onMenu={() => setMenu(true)} />

      <CoachMenu
        open={menu}
        onClose={() => setMenu(false)}
        canStartNew={chat.messages.length > 0 || Boolean(chat.conversationId)}
        onNewChat={chat.newChat}
        onPastChats={() => setHistory(true)}
      />
      <ChatHistorySheet
        open={history}
        onClose={() => setHistory(false)}
        currentId={chat.conversationId}
        onOpen={(id) => {
          following.current = true;
          void chat.openChat(id);
        }}
        onDelete={chat.deleteChat}
      />

      <View style={{ flex: 1 }}>
        <ScrollView
          ref={scrollRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onScroll={onScroll}
          scrollEventThrottle={64}
          // Follow the conversation as replies stream in, unless the reader scrolled up.
          onContentSizeChange={() => {
            if (chat.messages.length > 0 && following.current) scrollRef.current?.scrollToEnd({ animated: true });
          }}
          contentContainerStyle={styles.thread}
        >
          {chat.status === "loading" ? (
            <ThreadSkeleton />
          ) : chat.status === "error" ? (
            <Card>
              <FieldError>{chat.loadError}</FieldError>
              <Button variant="secondary" icon={RotateCw} onPress={chat.reload}>
                Try again
              </Button>
            </Card>
          ) : chat.messages.length === 0 ? (
            <Intro onPick={send} locked={coachLocked} />
          ) : (
            chat.messages.map((m) => (
              <Animated.View key={m.id} entering={bubbleIn}>
                <Bubble message={m} onRate={chat.rate} />
              </Animated.View>
            ))
          )}

          {followUps.length > 0 && chat.status === "ready" && (
            <FollowUps items={followUps} disabled={chat.sending} onPick={send} />
          )}

          {chat.problem && <ProblemNotice problem={chat.problem} />}
        </ScrollView>

        {awayFromEnd && chat.messages.length > 0 && (
          <Animated.View entering={FadeIn.duration(160)} exiting={FadeOut.duration(160)} style={styles.latestWrap}>
            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Jump to the latest message"
              onPress={() => toEnd()}
              style={styles.latest}
            >
              <ArrowDown size={18} color={c.ink} strokeWidth={2.2} />
            </PressableScale>
          </Animated.View>
        )}
      </View>

      {showLeft && (
        <Text variant="caption" color={c.ink2} center style={styles.left}>
          {chat.left === 0
            ? "That's today's last message. Your coach is back at midnight."
            : `${chat.left} ${chat.left === 1 ? "message" : "messages"} left today · resets at midnight`}
        </Text>
      )}

      <Composer
        draft={chat.draft}
        onChangeDraft={chat.setDraft}
        editable={chat.status === "ready"}
        sending={chat.sending}
        canSend={canSend}
        onSend={() => send(chat.draft)}
        onStop={chat.stop}
      />
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((c, shadows) => ({
  thread: { flexGrow: 1, paddingHorizontal: gutter, paddingTop: 0, paddingBottom: 20, gap: 16 },
  latestWrap: { position: "absolute", bottom: 12, alignSelf: "center" },
  latest: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.line,
    ...shadows.card,
  },
  left: { paddingHorizontal: gutter, paddingTop: 6 },
}));
