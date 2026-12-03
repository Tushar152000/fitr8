import { CameraView } from "expo-camera";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { ChevronLeft, Image as ImageIcon } from "lucide-react-native";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AiLimitSheet } from "@/components/log/ai-limit-sheet";
import { cam } from "@/components/log/camera/cam";
import { CameraSideButton, CameraTopButton, Shutter } from "@/components/log/camera/camera-buttons";
import { CameraBusy, CameraError, CameraPermission } from "@/components/log/camera/camera-overlays";
import { Corners } from "@/components/log/camera/corners";
import { Text } from "@/components/ui";
import { api, errorMessage } from "@/lib/api";
import { choiceParams, dayFromParam, mealFromParam } from "@/lib/meal-param";
import { compressPhoto, uploadPhoto } from "@/lib/photo";
import { handlePremiumError, lockedNow, openPremium } from "@/lib/premium";
import { useCameraAutoPermission } from "@/lib/use-camera-auto-permission";
import { useScanLimit } from "@/lib/use-scan-limit";
import { haptic } from "@/lib/haptics";

/** Labels have small print, so keep more pixels than a plate photo. */
const LABEL_MAX_SIDE = 1600;

/** Screen 7f: dark camera with a tall frame for the nutrition table. Uses 1 photo scan. */
export default function LabelCamera() {
  const params = useLocalSearchParams<{ meal?: string; date?: string; barcode?: string; name?: string }>();
  // The meal and day are picked when the label values are checked; carry what's chosen so far.
  const choice = choiceParams(mealFromParam(params.meal), dayFromParam(params.date));
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [permission, requestPermission] = useCameraAutoPermission();
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<"idle" | "uploading" | "reading">("idle");
  const [error, setError] = useState<string | null>(null);
  const limit = useScanLimit();
  const busy = phase !== "idle";

  async function submit(photo: { uri: string; width: number; height: number }) {
    setError(null);
    setPhase("uploading");
    try {
      const photoKey = await uploadPhoto(await compressPhoto(photo, LABEL_MAX_SIDE, 0.88));
      setPhase("reading");
      const scan = await api<{ id: string }>("/api/foods/label", {
        json: { photoKey, barcode: params.barcode, name: params.name },
      });
      router.replace({ pathname: "/log/label/[id]", params: { id: scan.id, ...choice } });
    } catch (e) {
      setPhase("idle");
      if (handlePremiumError(e, choice) || limit.catchLimit(e)) return;
      setError(errorMessage(e, "Couldn't read the label. Try again."));
    }
  }

  /** Label reading is Premium: checked before the photo is taken or picked, never after. */
  async function allowed() {
    if (!(await lockedNow("label_scan"))) return true;
    openPremium("label_scan", choice);
    return false;
  }

  const capturing = useRef(false);

  async function shoot() {
    // One capture at a time: a double tap must not upload twice (two meals, two scans used).
    if (capturing.current) return;
    capturing.current = true;
    try {
      await shootOnce();
    } finally {
      capturing.current = false;
    }
  }

  async function shootOnce() {
    if (!camera.current || !ready || !(await allowed())) return;
    try {
      haptic.press(); // the shutter
      const photo = await camera.current.takePictureAsync({ quality: 0.95 });
      if (photo) await submit(photo);
    } catch {
      setError("Couldn't take the photo. Try again.");
    }
  }

  async function pick() {
    // One capture at a time: a double tap must not upload twice (two meals, two scans used).
    if (capturing.current) return;
    capturing.current = true;
    try {
      await pickOnce();
    } finally {
      capturing.current = false;
    }
  }

  async function pickOnce() {
    if (!(await allowed())) return;
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 1 });
    const asset = result.canceled ? null : result.assets[0];
    if (asset) await submit(asset);
  }

  const granted = permission?.granted;
  return (
    <View style={styles.root}>
      {/* As /log: the camera fills the whole screen; the header and controls sit on it over shades. */}
      <View style={StyleSheet.absoluteFill}>
        <LinearGradient colors={VIEWFINDER} style={StyleSheet.absoluteFill} />
        {granted && (
          <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="back" onCameraReady={() => setReady(true)} />
        )}
      </View>
      <LinearGradient
        colors={SHADE_TOP}
        locations={[0, (insets.top + TOP_CONTENT) / (insets.top + TOP_CONTENT + FADE), 1]}
        style={[styles.shade, { top: 0, height: insets.top + TOP_CONTENT + FADE, pointerEvents: "none" }]}
      />
      <LinearGradient
        colors={SHADE_BOTTOM}
        locations={[0, FADE / (FADE + BOTTOM_CONTENT + insets.bottom), 1]}
        style={[styles.shade, { bottom: 0, height: FADE + BOTTOM_CONTENT + insets.bottom, pointerEvents: "none" }]}
      />

      <View style={[styles.layout, { paddingTop: insets.top + 8, pointerEvents: "box-none" }]}>
        <View style={styles.header}>
          <CameraTopButton icon={ChevronLeft} label="Back" onPress={() => router.back()} />
          <Text variant="heading2" color={cam.white} numberOfLines={1} style={{ flex: 1 }}>
            Photograph the label
          </Text>
        </View>

        {/* The framing area: corner guides round the nutrition table, the hint at its foot. */}
        <View style={[styles.frame, { pointerEvents: "box-none" }]}>
          {!granted && (
            <CameraPermission
              message="Allow the camera to photograph the label, or pick a photo from your gallery."
              canAsk={permission?.canAskAgain !== false}
              onAllow={requestPermission}
            />
          )}
          <View style={[StyleSheet.absoluteFill, { marginHorizontal: 20, marginBottom: 56, pointerEvents: "none" }]}>
            <Corners />
          </View>
          <View style={[styles.hint, { pointerEvents: "none" }]}>
            <Text variant="labelMedium" color={cam.white}>
              Whole table in frame · per 100 g visible
            </Text>
          </View>
        </View>

        {error && <CameraError message={error} />}

        <View style={[styles.controls, { paddingBottom: Math.max(24, insets.bottom + 11) }]}>
          <CameraSideButton
            caption="Gallery"
            accessibilityLabel="Pick from gallery"
            icon={ImageIcon}
            onPress={pick}
            disabled={busy}
          />
          <View style={{ alignItems: "center", gap: 8 }}>
            <Shutter
              accessibilityLabel="Take photo of label"
              onPress={shoot}
              disabled={busy || !granted || !ready}
              dimmed={busy || !granted}
            />
            <Text variant="labelStrong" color={cam.white}>
              Snap
            </Text>
          </View>
          {/* Balances the gallery button so the shutter stays centred. */}
          <View style={{ width: 56 }} />
        </View>
      </View>

      {busy && <CameraBusy label={phase === "uploading" ? "Uploading…" : "Reading the label…"} />}

      <AiLimitSheet {...limit.sheet} params={choice} />
    </View>
  );
}

/** The same viewfinder fill and shades as /log (Figma "Snap your meal"). */
const VIEWFINDER = ["#2a2e33", "#121416"] as const;
const SHADE_TOP = ["rgba(0,0,0,0.75)", "rgba(0,0,0,0.5)", "rgba(0,0,0,0)"] as const;
const SHADE_BOTTOM = ["rgba(0,0,0,0)", "rgba(0,0,0,0.5)", "rgba(0,0,0,0.75)"] as const;
/** Height of the header under the status bar (8 + 44) and of the controls. */
const TOP_CONTENT = 52;
const BOTTOM_CONTENT = 150;
const FADE = 70;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: cam.panel },
  shade: { position: "absolute", left: 0, right: 0 },
  layout: { flex: 1, paddingHorizontal: 20, gap: 16 },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  frame: { flex: 1 },
  hint: {
    position: "absolute",
    bottom: 8,
    alignSelf: "center",
    borderRadius: 100,
    backgroundColor: "rgba(0,0,0,0.5)",
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingTop: 16,
  },
});
