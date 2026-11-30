import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type PressableProps } from "react-native";
import { PRIMARY_PILL } from "@/lib/gradients";
import { MovingGradient } from "./moving-gradient";

/**
 * Round button filled with the black → olive gradient (no shadow): the coach's send and stop
 * buttons (diagonally moving, `MovingGradient`) and the tab bar's camera (60 px, `still`: the
 * gradient/primary fill, black easing into olive towards the bottom, as before 2026-11-28). Sinks
 * to 96 % while pressed.
 */
export function GradientFab({
  size = 60,
  still,
  disabled,
  children,
  ...rest
}: Omit<PressableProps, "style" | "children"> & { size?: number; still?: boolean; children: ReactNode }) {
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      style={({ pressed }) => [round, pressed && !disabled && { transform: [{ scale: 0.96 }] }]}
    >
      {still ? (
        <LinearGradient {...PRIMARY_PILL} style={[styles.fill, round]}>
          {children}
        </LinearGradient>
      ) : (
        <View style={[styles.fill, round]}>
          <MovingGradient width={size} height={size} />
          {/* Its own layer: on web an icon (svg) right after the absolute gradient paints under it. */}
          <View>{children}</View>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
});
