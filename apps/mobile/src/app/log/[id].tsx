import type { MealDetailDto } from "@fitr8/contracts";
import { useQuery } from "@tanstack/react-query";
import { useLocalSearchParams } from "expo-router";
import { Plus } from "lucide-react-native";
import { useEffect, useState } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AddItemSheet } from "@/components/log/add-item-sheet";
import { AiLimitSheet } from "@/components/log/ai-limit-sheet";
import { MealItemList } from "@/components/log/meal-item-list";
import { Analysing, Failed, Found } from "@/components/log/meal-states";
import { MealWhen } from "@/components/log/meal-when";
import { DetailsCard } from "@/components/log/review/details-card";
import { GheeCard } from "@/components/log/review/ghee-card";
import { MealHeader } from "@/components/log/review/meal-header";
import { ReviewFooter } from "@/components/log/review/review-footer";
import { ReviewTitle } from "@/components/log/review/review-title";
import { SaveAsMeal } from "@/components/log/review/save-as-meal";
import { SaveMealSheet } from "@/components/log/save-meal-sheet";
import { QueryError } from "@/components/query-error";
import { MealSkeleton } from "@/components/skeletons";
import { Button, Text } from "@/components/ui";
import { track } from "@/lib/analytics";
import { showToast } from "@/lib/toast";
import { useLeaveLog } from "@/lib/use-leave-log";
import { api, ApiError, errorMessage } from "@/lib/api";
import { confirmAction } from "@/lib/confirm";
import { MEAL_LABEL, mealTitle } from "@/lib/format";
import { choiceParams, dayFromParam, dayLabel, viewableDay } from "@/lib/meal-param";
import { fromItems, toConfirmPayload, totals, type Row } from "@/lib/meal-rows";
import { refreshDay } from "@/lib/query";
import { gutter, useColors } from "@/lib/theme";
import { useScanLimit } from "@/lib/use-scan-limit";
import { showDay } from "@/lib/view-day";
import { haptic } from "@/lib/haptics";

/** GET /api/meals/:id, with the one hint the screen reads from the model's raw output. */
type MealDto = Omit<MealDetailDto, "aiRaw"> & { aiRaw: { hiddenFatLikely?: boolean } | null };

const POLL_MS = 1000;
const POLL_GIVE_UP_MS = 60_000;

/** Screens 8 / 9 / 9b: analysing → review and confirm → or couldn't read. Also edits a saved meal. */
export default function ConfirmMealScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [slow, setSlow] = useState(false);
  const [pollKey, setPollKey] = useState(0); // bumps on re-check to restart the give-up timer
  // This screen watched the analysis finish, so show "Found N items" first.
  const [sawAnalysing, setSawAnalysing] = useState(false);
  const meal = useQuery({
    queryKey: ["meal", id],
    queryFn: () => api<MealDto>(`/api/meals/${id}`),
    // Poll while the worker analyses (design: every 1 s, give up after 60 s).
    refetchInterval: (q) => {
      const s = q.state.data?.status;
      return (s === "PENDING" || s === "ANALYZING") && !slow ? POLL_MS : false;
    },
    staleTime: 0,
  });
  const status = meal.data?.status;
  const analysing = status === "PENDING" || status === "ANALYZING";
  if (analysing && !sawAnalysing) setSawAnalysing(true);

  useEffect(() => {
    if (!analysing) return;
    const t = setTimeout(() => setSlow(true), POLL_GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [analysing, pollKey]);

  if (meal.isPending) {
    return (
      <View style={{ flex: 1, backgroundColor: c.ground, padding: gutter, paddingTop: 80, gap: 12 }}>
        <MealSkeleton />
      </View>
    );
  }
  if (meal.isError) {
    return (
      <View style={{ flex: 1, backgroundColor: c.ground, padding: gutter, paddingTop: 80 }}>
        <QueryError error={meal.error} onRetry={() => meal.refetch()} />
      </View>
    );
  }
  return (
    <Editor
      key={analysing ? "wait" : "ready"}
      meal={meal.data}
      slow={slow}
      live={sawAnalysing}
      onRechecked={() => {
        setSlow(false);
        setPollKey((k) => k + 1);
        meal.refetch();
      }}
    />
  );
}

function Editor({
  meal,
  slow,
  live,
  onRechecked,
}: {
  meal: MealDto;
  slow: boolean;
  /** This screen watched the analysis finish (so show "Found N items" first). */
  live: boolean;
  onRechecked: () => void;
}) {
  const c = useColors();
  // After saving or deleting: back where logging started (Home, Meals …), not always Home.
  const leaveLog = useLeaveLog();
  const insets = useSafeAreaInsets();
  const analysing = meal.status === "PENDING" || meal.status === "ANALYZING";
  const saved = meal.status === "CONFIRMED";
  const initial = fromItems(meal.items);
  const [rows, setRowsState] = useState<Row[]>(initial.rows);
  const setRows = (f: (all: Row[]) => Row[]) => setRowsState(f);
  const [ghee, setGhee] = useState(saved ? initial.ghee : Boolean(meal.aiRaw?.hiddenFatLikely) || initial.ghee);
  const [note, setNote] = useState(meal.note ?? "");
  // Starts as the slot it was logged in (from the time of day); the user can move it.
  const [slot, setSlot] = useState(meal.mealType);
  // Design 8 → 9: after a live analysis, show "Found N items" until the user taps Review.
  const [found, setFound] = useState(live && meal.status === "READY" && initial.rows.length > 0);
  const [saving, setSaving] = useState(false);
  const [rechecking, setRechecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [savedAs, setSavedAs] = useState<string | null>(null);
  const limit = useScanLimit();

  // Ghee/oil only makes sense for cooked food, not a coffee or a shake.
  const gheeRelevant = rows.length === 0 || rows.some((r) => !r.isLiquid);
  const withGhee = ghee && gheeRelevant;
  const sum = totals(rows, withGhee);
  const mealLabel = MEAL_LABEL[slot].toLowerCase();
  // A forgotten meal logged for an earlier day: say which day, and go back to it after saving.
  // The meal's own day (null = today), also when it's older than the logging window (an edit of
  // an old meal): copy and "back to the day" use it. New logs (limit params) stay inside the window.
  const pastDay = viewableDay(meal.date.slice(0, 10));
  const limitParams = choiceParams(meal.mealType, dayFromParam(meal.date.slice(0, 10)));
  const backToDay = () => {
    showDay(pastDay);
    leaveLog();
  };
  const manual = meal.source === "TEXT" && !meal.inputText;

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await api(`/api/meals/${meal.id}`, {
        method: "PUT",
        json: { ...toConfirmPayload(rows, withGhee, note), mealType: slot },
      });
      // Editing an already-saved meal is not a new log.
      if (meal.status !== "CONFIRMED") track("meal_logged", { method: meal.source === "PHOTO" ? "photo" : "type" });
      haptic.success();
      refreshDay(meal.date.slice(0, 10));
      backToDay();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Couldn't save. Try again.");
      setSaving(false);
    }
  }

  /** Run the AI again: with the Details note, or as a plain retry after an error (design 9b). */
  async function recheck(withNote = true) {
    setRechecking(true);
    setError(null);
    const body = withNote && note.trim() ? { note: note.trim() } : {};
    try {
      await api(`/api/meals/${meal.id}/recheck`, { json: body });
      onRechecked();
    } catch (e) {
      if (!limit.catchLimit(e, { needsUsage: true })) setError(errorMessage(e, "Couldn't re-check. Try again."));
    } finally {
      setRechecking(false);
    }
  }

  async function remove() {
    if (
      !(await confirmAction(
        "Delete this meal?",
        `It comes off ${pastDay ? (dayLabel(pastDay) === "Yesterday" ? "yesterday's" : `${dayLabel(pastDay)}'s`) : "today's"} totals.`,
        "Delete",
      ))
    )
      return;
    try {
      await api(`/api/meals/${meal.id}`, { method: "DELETE" });
      refreshDay(meal.date.slice(0, 10));
      backToDay();
    } catch (e) {
      setError(errorMessage(e, "Couldn't delete. Try again."));
    }
  }

  const editing = !analysing && meal.status !== "FAILED" && !found;
  const title = saved
    ? `Edit ${mealLabel}`
    : rows.length === 0
      ? "Add what you ate"
      : manual
        ? `${rows.length} ${rows.length === 1 ? "item" : "items"}`
        : `We found ${rows.length} ${rows.length === 1 ? "item" : "items"}`;
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: c.ground }}
      // Padding on Android too: the app is edge-to-edge, so the window no longer resizes for the
      // keyboard and the field or Save button would sit behind it.
      behavior="padding"
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: editing ? 16 : Math.max(16, insets.bottom) }}
      >
        <MealHeader meal={meal} scanning={analysing} top={insets.top} />
        <View style={{ flex: 1, paddingHorizontal: gutter, paddingTop: 16, gap: 16 }}>
          {analysing ? (
            <Analysing slow={slow} mealType={meal.mealType} hasPhoto={Boolean(meal.photoUrl)} />
          ) : meal.status === "FAILED" ? (
            <Failed
              mealType={meal.mealType}
              errorText={meal.error}
              onRetry={() => recheck(false)}
              retrying={rechecking}
              error={error}
              onDelete={remove}
            />
          ) : found ? (
            <Found count={rows.length} onReview={() => setFound(false)} />
          ) : (
            <>
              <View style={{ gap: 4 }}>
                <ReviewTitle title={title} onDelete={remove} />
                {meal.aiNotes && !manual && (
                  <Text variant="bodySm" color={c.ink2}>
                    {meal.aiNotes}
                  </Text>
                )}
              </View>
              {/* A meal being edited keeps its slot: no meal chips (user decision 2026-11-27). */}
              {!saved && <MealWhen mealType={slot} onMealType={setSlot} />}
              {(pastDay || (rows.length > 0 && !manual)) && (
                <View style={{ gap: 4 }}>
                  {pastDay && (
                    <Text variant="labelStrong" color={c.brandText}>
                      {dayLabel(pastDay) === "Yesterday" ? "Logging for yesterday" : `Logging for ${dayLabel(pastDay)}`}
                    </Text>
                  )}
                  {rows.length > 0 && !manual && (
                    <Text variant="labelRegular" color={c.ink2}>
                      Check portions — tap − or + to adjust.
                    </Text>
                  )}
                </View>
              )}

              <View style={{ gap: 12 }}>
                <MealItemList rows={rows} onRowsChange={setRows} />
                {/* One compact line: add an item, and save as a meal (icon). */}
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <Button variant="dashed" icon={Plus} style={{ flex: 1 }} onPress={() => setAddOpen(true)}>
                    Add item
                  </Button>
                  {rows.length > 0 && <SaveAsMeal savedAs={savedAs} onSave={() => setSaveOpen(true)} />}
                </View>
              </View>

              {gheeRelevant && <GheeCard checked={ghee} onChange={setGhee} />}

              <DetailsCard note={note} onNoteChange={setNote} onRecheck={() => recheck(true)} rechecking={rechecking} />
            </>
          )}
        </View>
      </ScrollView>

      {editing && (
        <ReviewFooter
          sum={sum}
          error={error}
          onSave={save}
          saving={saving}
          disabled={rows.length === 0}
          label={saved ? "Save changes" : `Save to ${mealLabel}`}
          bottom={insets.bottom}
        />
      )}

      <AiLimitSheet {...limit.sheet} params={limitParams} />
      <SaveMealSheet
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        onSaved={(name) => {
          setSavedAs(name);
          setSaveOpen(false);
          showToast(`Saved as "${name}" — one tap to log it next time`);
        }}
        rows={rows}
        ghee={withGhee}
        mealType={meal.mealType}
        suggestedName={mealTitle(
          rows.map((r) => r.name),
          MEAL_LABEL[meal.mealType],
        )}
      />
      <AddItemSheet
        open={addOpen}
        mealType={meal.mealType}
        onClose={() => setAddOpen(false)}
        onAdd={(added) => {
          setRows((all) => [...all, ...added]);
          setAddOpen(false);
        }}
      />
    </KeyboardAvoidingView>
  );
}
