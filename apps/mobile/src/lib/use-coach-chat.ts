import type {
  CoachCard,
  CoachChatInput,
  CoachConversationView,
  CoachFeedbackInput,
  CoachFeedbackRating,
  CoachMessageView,
  CoachStreamEvent,
} from "@fitr8/contracts";
import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { api, ApiError, apiStream, errorMessage } from "@/lib/api";
import { track } from "@/lib/analytics";
import { haptic } from "@/lib/haptics";
import { readConversationId, writeConversationId } from "@/lib/coach-store";
import { openPremium, premiumFeatureOf } from "@/lib/premium";
import { queryClient, refreshDay } from "@/lib/query";

type ToolEvent = Extract<CoachStreamEvent, { type: "tool" }>;

/** What each of the coach's writing tools changes (apps/api coach-toolbox.ts). Reads change nothing. */
const TOOL_KEYS: Record<string, readonly (readonly string[])[]> = {
  log_water: [["water"], ["day"]],
  // The water target follows weight (same as the weigh-in sheet).
  log_weigh_in: [["progress"], ["plan"], ["measurements"], ["day"], ["water"]],
  remember: [["coach", "memories"]],
  forget: [["coach", "memories"]],
};
const READ_ONLY = /^(get_|search_)/;

/**
 * After a reply: refresh what the tools it ran changed (it used to refetch every query in the
 * app). A drafted meal goes through the day refresh; an unknown tool (a newer API) refreshes all.
 */
function invalidateAfterTools(tools: Set<string>) {
  for (const name of tools) {
    if (READ_ONLY.test(name)) continue;
    if (name === "draft_meal") refreshDay();
    else if (TOOL_KEYS[name])
      for (const queryKey of TOOL_KEYS[name])
        // ["day"] alone is today's dashboard only (logged today), not every past day's page.
        void queryClient.invalidateQueries({ queryKey: [...queryKey], exact: queryKey.join() === "day" });
    else {
      void queryClient.invalidateQueries();
      return;
    }
  }
}
export type ToolStatus = ToolEvent["status"];
/** One tool the coach ran for a reply, with how it went. */
export type ToolChip = { id: string; label: string; status: ToolStatus };
export type CoachMessage = {
  id: string;
  /** The reply's id on the server (for feedback): set when it finished, or loaded from a past chat. */
  serverId?: string;
  role: CoachMessageView["role"];
  text: string;
  tools: ToolChip[];
  /** Cards a tool made for this reply (the drafted meal, water, a weigh-in). */
  cards?: CoachCard[];
  /** Follow-up questions the coach offered (shown under the latest reply only). */
  suggestions?: string[];
  feedback?: CoachFeedbackRating | null;
  streaming?: boolean;
  /** The reply stopped before the coach finished (user stop, dropped connection, server error). */
  cut?: boolean;
};
/** Why the last message didn't get a full reply: today's chat limit, or anything else. */
export type CoachProblem = { kind: "limit" | "error"; message: string };

export const COACH_MAX_LENGTH = 2000; // CoachChatSchema
/** React Query key of the past-chats list (GET /api/coach/conversations). */
export const COACH_CHATS_KEY = ["coach-chats"] as const;

const fromView = (m: CoachMessageView): CoachMessage => ({
  id: m.id,
  serverId: m.role === "assistant" ? m.id : undefined,
  role: m.role,
  text: m.text,
  tools: m.actions.map((label, i) => ({ id: `${m.id}-${i}`, label, status: "done" })),
  // `?? []`: older API builds don't send these yet.
  cards: m.cards ?? [],
  suggestions: m.suggestions ?? [],
  feedback: m.feedback ?? null,
});

function upsertTool(tools: ToolChip[], e: ToolEvent): ToolChip[] {
  const next = { id: e.id, label: e.label, status: e.status };
  return tools.some((t) => t.id === e.id) ? tools.map((t) => (t.id === e.id ? next : t)) : [...tools, next];
}

/**
 * The coach conversation: reopens the last thread, streams replies over SSE (text and tool chips),
 * and keeps the draft. When `locked` (free plan), sending keeps the draft and opens Premium.
 * `/coach?ask=…` opens with that question in the composer (not sent), e.g. the Meals suggestion card.
 * Also: follow-up chips, rating replies, how many messages are left today, opening past chats.
 * Leaving the screen stops the reply (the server aborts the model stream on disconnect).
 */
export function useCoachChat({ locked }: { locked: boolean }) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CoachMessage[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [loadError, setLoadError] = useState("");
  const [reloads, setReloads] = useState(0);
  const { ask } = useLocalSearchParams<{ ask?: string }>();
  const [draft, setDraft] = useState(() => (typeof ask === "string" ? ask.slice(0, COACH_MAX_LENGTH) : ""));
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<CoachProblem | null>(null);
  /** Messages left today, from the last reply (null until one arrives). */
  const [left, setLeft] = useState<number | null>(null);
  const streamRef = useRef<AbortController | null>(null);

  // Reopen the last thread, if there is one.
  useEffect(() => {
    const ctrl = new AbortController();
    (async () => {
      const id = await readConversationId();
      if (ctrl.signal.aborted) return;
      if (!id) {
        setStatus("ready");
        return;
      }
      try {
        const view = await api<CoachConversationView>(`/api/coach/conversations/${encodeURIComponent(id)}`, {
          signal: ctrl.signal,
        });
        setConversationId(view.id);
        setMessages(view.messages.map(fromView));
        setStatus("ready");
      } catch (error) {
        if (ctrl.signal.aborted) return;
        if (error instanceof ApiError && error.status === 404) {
          // Deleted or from another account: start fresh.
          await writeConversationId(null);
          setStatus("ready");
          return;
        }
        setLoadError(errorMessage(error, "Couldn't open your chat."));
        setStatus("error");
      }
    })();
    return () => ctrl.abort();
  }, [reloads]);

  // Leaving the screen stops the reply (the server aborts the model stream on disconnect).
  useEffect(() => {
    const stream = streamRef;
    return () => stream.current?.abort();
  }, []);

  async function send(raw: string) {
    const message = raw.trim().slice(0, COACH_MAX_LENGTH);
    if (!message || sending) return;
    // Free plan: the coach is Premium. Keep what they typed in case Premium is on later.
    if (locked) {
      setDraft(message);
      return openPremium("coach");
    }
    const stamp = Date.now();
    const replyId = `reply-${stamp}`;
    const userId = `me-${stamp}`;
    const patch = (fn: (m: CoachMessage) => CoachMessage) =>
      setMessages((all) => all.map((m) => (m.id === replyId ? fn(m) : m)));

    setProblem(null);
    setDraft("");
    setSending(true);
    setMessages((all) => [
      // The previous reply's follow-ups are spent once something new is asked.
      ...all.map((m) => (m.suggestions?.length ? { ...m, suggestions: [] } : m)),
      { id: userId, role: "user", text: message, tools: [] },
      { id: replyId, role: "assistant", text: "", tools: [], streaming: true },
    ]);

    const ctrl = new AbortController();
    streamRef.current = ctrl;
    let gotReply = false;
    /** Tools that finished in this reply: only what they change is refreshed afterwards. */
    const usedTools = new Set<string>();
    let serverError: string | null = null;
    let dropped = false;
    try {
      const body: CoachChatInput = { conversationId: conversationId ?? undefined, message };
      track("coach_message", {});
      await apiStream<CoachStreamEvent>("/api/coach/chat", {
        json: body,
        signal: ctrl.signal,
        onEvent: (e) => {
          switch (e.type) {
            case "conversation":
              setConversationId(e.conversationId);
              writeConversationId(e.conversationId);
              break;
            case "text":
              gotReply = true;
              patch((m) => ({ ...m, text: m.text + e.delta }));
              break;
            case "tool":
              gotReply = true;
              if (e.status === "done") usedTools.add(e.name);
              patch((m) => ({
                ...m,
                tools: upsertTool(m.tools, e),
                ...(e.card ? { cards: [...(m.cards ?? []), e.card] } : {}),
              }));
              break;
            case "suggestions":
              patch((m) => ({ ...m, suggestions: e.items }));
              break;
            case "done":
              patch((m) => ({ ...m, streaming: false, serverId: e.messageId, feedback: null }));
              if (typeof e.left === "number") setLeft(e.left);
              haptic.tap();
              break;
            case "error":
              serverError = e.message;
              break;
          }
        },
      });
      if (serverError) setProblem({ kind: "error", message: serverError });
    } catch (error) {
      const premiumFeature = premiumFeatureOf(error);
      if (premiumFeature) {
        setMessages((all) => all.filter((m) => m.id !== replyId && m.id !== userId));
        setDraft(message);
        openPremium(premiumFeature);
      } else if (!ctrl.signal.aborted) {
        dropped = true;
        const limit = error instanceof ApiError && error.status === 429;
        setProblem({
          kind: limit ? "limit" : "error",
          message: errorMessage(error, "Something went wrong. Try again."),
        });
        if (!gotReply) {
          // Nothing came back: take the message out of the thread and give it back to edit or resend.
          setMessages((all) => all.filter((m) => m.id !== replyId && m.id !== userId));
          setDraft(message);
        }
      }
    } finally {
      if (streamRef.current === ctrl) streamRef.current = null;
      const stopped = ctrl.signal.aborted || dropped || serverError !== null;
      setMessages((all) =>
        all
          .filter((m) => !(m.id === replyId && !m.text && m.tools.length === 0))
          .map((m) =>
            m.id === replyId
              ? {
                  ...m,
                  cut: m.streaming && stopped ? true : m.cut,
                  streaming: false,
                  tools: m.tools.map((t) => (t.status === "running" ? { ...t, status: "error" } : t)),
                }
              : m,
          ),
      );
      setSending(false);
      // The coach may have logged water, a weigh-in or drafted a meal: refresh only what those touch.
      invalidateAfterTools(usedTools);
      void queryClient.invalidateQueries({ queryKey: COACH_CHATS_KEY });
    }
  }

  /** Stops the reply being streamed; what arrived so far stays, marked as cut. */
  function stop() {
    streamRef.current?.abort();
  }

  function newChat() {
    streamRef.current?.abort();
    setMessages([]);
    setConversationId(null);
    setProblem(null);
    setDraft("");
    setStatus("ready");
    writeConversationId(null);
  }

  /** Reopen a past chat (from the history sheet). */
  async function openChat(id: string) {
    if (id === conversationId) return;
    streamRef.current?.abort();
    setProblem(null);
    setMessages([]);
    setStatus("loading");
    await writeConversationId(id);
    setReloads((n) => n + 1);
  }

  /** Delete a past chat; deleting the open one starts a new chat. */
  async function deleteChat(id: string) {
    await api(`/api/coach/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (id === conversationId) newChat();
    void queryClient.invalidateQueries({ queryKey: COACH_CHATS_KEY });
  }

  /** Thumbs up / down on a reply (tap the same one again to clear). Optimistic; reverts on failure. */
  async function rate(message: CoachMessage, rating: CoachFeedbackRating) {
    if (!message.serverId) return;
    const before = message.feedback ?? null;
    const next = before === rating ? null : rating;
    const set = (feedback: CoachFeedbackRating | null) =>
      setMessages((all) => all.map((m) => (m.id === message.id ? { ...m, feedback } : m)));
    set(next);
    haptic.select();
    try {
      const body: CoachFeedbackInput = { rating: next };
      await api(`/api/coach/messages/${encodeURIComponent(message.serverId)}/feedback`, {
        method: "POST",
        json: body,
      });
    } catch {
      set(before);
    }
  }

  return {
    conversationId,
    messages,
    status,
    loadError,
    reload: () => setReloads((n) => n + 1),
    draft,
    setDraft,
    sending,
    problem,
    send,
    stop,
    newChat,
    openChat,
    deleteChat,
    rate,
    left,
  };
}
