import { WHATSAPP_ICON } from "@fitr8/contracts";
import type { LucideIcon } from "lucide-react-native";
import Svg, { Path } from "react-native-svg";

/**
 * The WhatsApp logo in its brand green, shaped like a lucide icon (size, color ignored) so it fits
 * `MenuRow`/`PillButton` `icon` props. Support links show this instead of the number (2026-12-01).
 */
function Glyph({ size = 24 }: { size?: number | string }) {
  return (
    <Svg width={size} height={size} viewBox={WHATSAPP_ICON.viewBox} fill={WHATSAPP_ICON.color}>
      <Path d={WHATSAPP_ICON.path} />
    </Svg>
  );
}

export const WhatsAppIcon = Glyph as unknown as LucideIcon;
